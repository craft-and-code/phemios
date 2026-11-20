//! Browser sign-in, native application configuration and account-scoped macOS Keychain storage.
use crate::{
    aede::{Aede, blocking, bridge},
    streaming_account::{Account, Owner},
};
use phemios_core::qobuz_auth::{self, valid_app_id, valid_private_key};
use security_framework::{
    item::{ItemClass, ItemSearchOptions},
    passwords::{delete_generic_password, set_generic_password},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{ErrorKind, Read},
    os::unix::fs::{MetadataExt, PermissionsExt},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::{State, Window, ipc::Channel};

const SERVICE: &str = "fr.craftandcode.phemios.streaming.qobuz";
const ITEM_NOT_FOUND: i32 = -25300;
const BUSY: &str = "Une connexion Qobuz est déjà en cours.";
const CANCELLED: &str = "Connexion Qobuz annulée.";
const UNAVAILABLE: &str = "Qobuz est indisponible pour ce compte Phémios.";
const PRIVATE_CONFIG: &str = "Protégez le fichier qobuz.env avec les permissions 600.";
const INVALID_CONFIG: &str = "La configuration locale Qobuz est incomplète ou illisible.";

struct Settings {
    app_id: String,
    private_key: String,
}

fn parse_settings(input: &str) -> Result<Settings, String> {
    let mut app_id = None;
    let mut private_key = None;
    for line in input.lines().map(str::trim) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let (name, value) = line.split_once('=').ok_or(INVALID_CONFIG)?;
        let value = value.trim();
        let value = value
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
            .unwrap_or(value);
        match name.trim() {
            "PHEMIOS_QOBUZ_APP_ID" if app_id.is_none() && valid_app_id(value) => {
                app_id = Some(value.to_owned());
            }
            "PHEMIOS_QOBUZ_PRIVATE_KEY" if private_key.is_none() && valid_private_key(value) => {
                private_key = Some(value.to_owned());
            }
            _ => return Err(INVALID_CONFIG.into()),
        }
    }
    Ok(Settings {
        app_id: app_id.ok_or(INVALID_CONFIG)?,
        private_key: private_key.ok_or(INVALID_CONFIG)?,
    })
}

fn read_settings(path: &Path) -> Result<Option<Settings>, String> {
    let original = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(INVALID_CONFIG.into()),
    };
    if !original.is_file() || original.permissions().mode() & 0o077 != 0 {
        return Err(PRIVATE_CONFIG.into());
    }
    let file = fs::File::open(path).map_err(|_| INVALID_CONFIG)?;
    let opened = file.metadata().map_err(|_| INVALID_CONFIG)?;
    if !opened.is_file()
        || opened.permissions().mode() & 0o077 != 0
        || (original.dev(), original.ino()) != (opened.dev(), opened.ino())
    {
        return Err(PRIVATE_CONFIG.into());
    }
    let mut input = String::new();
    file.take(4097)
        .read_to_string(&mut input)
        .map_err(|_| INVALID_CONFIG)?;
    if input.len() > 4096 {
        return Err(INVALID_CONFIG.into());
    }
    parse_settings(&input).map(Some)
}

fn local_settings() -> Result<Option<Settings>, String> {
    let home = std::env::var_os("HOME").ok_or(INVALID_CONFIG)?;
    read_settings(&PathBuf::from(home).join(".config/phemios/qobuz.env"))
}

struct Attempt {
    id: u32,
    key: String,
    cancelled: Arc<AtomicBool>,
}

#[derive(Clone, Default)]
pub(crate) struct Connections(Arc<Mutex<Option<Attempt>>>);

impl Connections {
    fn begin(&self, id: u32, key: &str) -> Result<Arc<AtomicBool>, String> {
        let mut pending = self.0.try_lock().map_err(|_| BUSY)?;
        if pending.is_some() {
            return Err(BUSY.into());
        }
        let cancelled = Arc::new(AtomicBool::new(false));
        *pending = Some(Attempt {
            id,
            key: key.into(),
            cancelled: cancelled.clone(),
        });
        Ok(cancelled)
    }

    fn cancel(&self, id: u32) -> Result<(), String> {
        if let Some(attempt) = self.0.lock().map_err(|_| BUSY)?.as_ref()
            && attempt.id == id
        {
            attempt.cancelled.store(true, Ordering::Release);
        }
        Ok(())
    }

    // The same lock linearizes a late return, cancellation and explicit disconnect.
    fn finish(&self, publish: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
        let mut pending = self.0.lock().map_err(|_| BUSY)?;
        let attempt = pending.take().ok_or(CANCELLED)?;
        if attempt.cancelled.load(Ordering::Acquire) {
            return Err(CANCELLED.into());
        }
        publish()
    }
}

fn check(version: u32, window: &Window) -> Result<(), String> {
    bridge(version)?;
    if window.label() != "main" {
        return Err(UNAVAILABLE.into());
    }
    Ok(())
}

#[derive(Serialize)]
pub(crate) struct Status {
    configured: bool,
    connected: bool,
}

#[tauri::command]
pub(crate) async fn qobuz_status(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
) -> Result<Status, String> {
    check(version, &window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    blocking(move || {
        // Ask only whether the item exists. Opening Streaming never reads the token itself.
        let saved = match ItemSearchOptions::new()
            .class(ItemClass::generic_password())
            .service(SERVICE)
            .account(&owner.key)
            .search()
        {
            Ok(_) => true,
            Err(error) if error.code() == ITEM_NOT_FOUND => false,
            Err(_) => {
                return Err(
                    "Impossible de consulter la session Qobuz dans le Trousseau macOS.".into(),
                );
            }
        };
        if saved {
            owner.admit()?;
        }
        let configured = local_settings();
        owner.current(|| {
            Ok(Status {
                // Allow removal of a saved account even if the operator subsequently damages its file.
                configured: if saved {
                    configured.ok().flatten().is_some()
                } else {
                    configured?.is_some()
                },
                connected: saved,
            })
        })
    })
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConnectRequest {
    request_id: u32,
    account: Account,
}

#[tauri::command]
pub(crate) fn qobuz_connect_start(
    version: u32,
    request: ConnectRequest,
    result: Channel<Option<String>>,
    window: Window,
    aede: State<'_, Aede>,
    connections: State<'_, Connections>,
) -> Result<(), String> {
    check(version, &window)?;
    let owner = Owner::capture(&aede, request.account, UNAVAILABLE)?;
    let connections = connections.inner().clone();
    let cancelled = connections.begin(request.request_id, &owner.key)?;
    tauri::async_runtime::spawn_blocking(move || {
        let retired = || cancelled.load(Ordering::Acquire) || owner.current(|| Ok(())).is_err();
        let grant = (|| {
            let config = local_settings()?.ok_or(INVALID_CONFIG)?;
            owner.admit()?;
            if retired() {
                return Err(CANCELLED.into());
            }
            let grant = qobuz_auth::connect(&config.app_id, &config.private_key, retired)?;
            owner.admit()?;
            grant.private_bytes()
        })();
        let outcome = connections.finish(|| {
            let bytes = grant?;
            owner.current(|| {
                set_generic_password(SERVICE, &owner.key, &bytes).map_err(|_| {
                    "Impossible d’enregistrer la session Qobuz dans le Trousseau macOS.".into()
                })
            })
        });
        let _ = result.send(outcome.err());
    });
    Ok(())
}

#[tauri::command]
pub(crate) async fn qobuz_connect_cancel(
    version: u32,
    request_id: u32,
    window: Window,
    connections: State<'_, Connections>,
) -> Result<(), String> {
    check(version, &window)?;
    let connections = connections.inner().clone();
    blocking(move || connections.cancel(request_id)).await
}

#[tauri::command]
pub(crate) async fn qobuz_disconnect(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    connections: State<'_, Connections>,
) -> Result<(), String> {
    check(version, &window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    let connections = connections.inner().clone();
    blocking(move || {
        let pending = connections.0.lock().map_err(|_| BUSY)?;
        owner.current(|| {
            if let Some(attempt) = pending.as_ref()
                && attempt.key == owner.key
            {
                attempt.cancelled.store(true, Ordering::Release);
            }
            match delete_generic_password(SERVICE, &owner.key) {
                Ok(()) => Ok(()),
                Err(error) if error.code() == ITEM_NOT_FOUND => Ok(()),
                Err(_) => {
                    Err("Impossible de supprimer la session Qobuz du Trousseau macOS.".into())
                }
            }
        })
    })
    .await
}

#[cfg(test)]
#[path = "qobuz_tests.rs"]
mod tests;
