//! Aède account admission and the macOS Keychain boundary for a private TIDAL collection.
use crate::aede::{Aede, blocking, bridge};
use crate::streaming_account::{Account, Owner};
use phemios_core::{
    federation::Source,
    tidal_auth::{
        AlbumPage, CatalogueQuery, CollectionSession, Entitlements, RECONNECT,
        client_id_from_config, configured_client_id,
    },
};
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};
use serde::{Deserialize, Serialize};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, Ordering},
};
use tauri::{State, Window, ipc::Channel};

const UNAVAILABLE: &str = "TIDAL est indisponible pour ce compte Phémios.";
const SERVICE: &str = "fr.craftandcode.phemios.streaming.tidal";
const ITEM_NOT_FOUND: i32 = -25300; // errSecItemNotFound
const BUSY: &str = "La connexion TIDAL est occupée. Réessayez.";
const KEYCHAIN_READ: &str = "Impossible de lire la session TIDAL dans le Trousseau macOS.";
const KEYCHAIN_WRITE: &str = "Impossible d’enregistrer la session TIDAL dans le Trousseau macOS.";
const KEYCHAIN_DELETE: &str = "Impossible de supprimer la session TIDAL du Trousseau macOS.";

#[derive(Default)]
pub(crate) struct Credentials(Arc<StoreGate>);

#[derive(Default)]
struct StoreGate {
    operation: Mutex<[Option<Remembered>; 2]>,
    revision: AtomicU64,
}

// One slot per engine source. A new native login must read its own Keychain entry.
struct Remembered {
    ticket: String,
    key: String,
    grant: Option<CollectionSession>,
    reconnect: bool,
    pending_save: bool,
}

impl Remembered {
    fn read<'a>(
        slot: &'a mut Option<Self>,
        ticket: &str,
        key: &str,
        load: impl FnOnce() -> Result<Self, String>,
    ) -> Result<&'a mut Self, String> {
        if slot
            .as_ref()
            .is_none_or(|entry| entry.ticket != ticket || entry.key != key)
        {
            *slot = None;
            *slot = Some(load()?);
        }
        slot.as_mut().ok_or_else(|| KEYCHAIN_READ.into())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConnectionStatus {
    connected: bool,
    client_id: Option<String>,
    reconnect: bool,
}

fn local_client_id() -> Option<String> {
    let path =
        std::path::PathBuf::from(std::env::var_os("HOME")?).join(".config/phemios/tidal.env");
    let metadata = std::fs::metadata(&path).ok()?;
    if !metadata.is_file() || metadata.len() > 4096 {
        return None;
    }
    let contents = std::fs::read_to_string(path).ok()?;
    client_id_from_config(&contents).map(str::to_owned)
}

impl Owner {
    fn slot<'a>(&self, slots: &'a mut [Option<Remembered>; 2]) -> &'a mut Option<Remembered> {
        &mut slots[match self.source {
            Source::Local => 0,
            Source::Server => 1,
        }]
    }

    fn remember(&self, grant: Option<CollectionSession>) -> Remembered {
        Remembered {
            ticket: self.ticket.clone(),
            key: self.key.clone(),
            grant,
            reconnect: false,
            pending_save: false,
        }
    }

    fn retained<'a>(
        &self,
        slots: &'a mut [Option<Remembered>; 2],
    ) -> Result<&'a mut Remembered, String> {
        self.current(|| Ok(()))?;
        Remembered::read(self.slot(slots), &self.ticket, &self.key, || {
            self.load().map(|grant| self.remember(grant))
        })
    }

    fn load(&self) -> Result<Option<CollectionSession>, String> {
        self.current(|| Ok(()))?;
        let result = match get_generic_password(SERVICE, &self.key) {
            Ok(bytes) => CollectionSession::open(&bytes).map(Some),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(None),
            Err(_) => Err(KEYCHAIN_READ.into()),
        };
        self.current(|| result)
    }

    fn save(&self, credentials: &CollectionSession) -> Result<(), String> {
        set_generic_password(SERVICE, &self.key, &credentials.private_bytes()?)
            .map_err(|_| KEYCHAIN_WRITE.into())
    }

    fn delete(&self) -> Result<(), String> {
        self.current(|| Ok(()))?;
        match delete_generic_password(SERVICE, &self.key) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(()),
            Err(_) => Err(KEYCHAIN_DELETE.into()),
        }
    }

    fn refresh(
        &self,
        credentials: &mut CollectionSession,
        pending_save: &mut bool,
        force: bool,
    ) -> Result<bool, String> {
        self.current(|| Ok(()))?;
        if *pending_save {
            self.save(credentials)?;
            *pending_save = false;
        }
        // A returned refresh token may already replace its predecessor at TIDAL.
        // Commit it to the captured slot while holding the credential gate.
        let refreshed = credentials.refresh(force)?;
        if refreshed {
            *pending_save = true;
            self.save(credentials)?;
            *pending_save = false;
        }
        self.current(|| Ok(refreshed))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConnectRequest {
    request_id: u32,
    client_id: String,
    account: Account,
}

#[tauri::command]
pub(crate) fn tidal_connect_start(
    version: u32,
    request: ConnectRequest,
    result: Channel<Option<String>>,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
    pending: State<'_, super::ConnectionTest>,
) -> Result<(), String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, request.account, UNAVAILABLE)?;
    let gate = credentials.0.clone();
    let revision = gate.revision.load(Ordering::Acquire);
    super::launch(
        &pending,
        request.request_id,
        request.client_id,
        result,
        move |test, cancelled| {
            owner.admit()?;
            let retired = || cancelled() || owner.current(|| Ok(())).is_err();
            let session = test.run_collection(retired)?;
            let mut slots = gate.operation.lock().map_err(|_| BUSY)?;
            owner.admit()?;
            if retired() || gate.revision.load(Ordering::Acquire) != revision {
                return Err("Test de connexion TIDAL annulé.".into());
            }
            owner.current(|| owner.save(&session))?;
            *owner.slot(&mut slots) = Some(owner.remember(Some(session)));
            Ok(())
        },
    )
}

#[tauri::command]
pub(crate) async fn tidal_albums(
    version: u32,
    account: Account,
    cursor: Option<String>,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<Option<AlbumPage>, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    let gate = credentials.0.clone();
    read_with_grant(owner, gate, move |session| {
        session.albums(cursor.as_deref())
    })
    .await
}

#[derive(Deserialize)]
pub(crate) struct CatalogueRequest {
    account: Account,
    query: CatalogueQuery,
    cursor: Option<String>,
}

#[tauri::command]
pub(crate) async fn tidal_catalogue(
    version: u32,
    request: CatalogueRequest,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<Option<AlbumPage>, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, request.account, UNAVAILABLE)?;
    read_with_grant(owner, credentials.0.clone(), move |session| {
        session.catalogue(&request.query, request.cursor.as_deref())
    })
    .await
}

#[tauri::command]
pub(crate) async fn tidal_entitlements(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<Option<Entitlements>, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    read_with_grant(
        owner,
        credentials.0.clone(),
        CollectionSession::entitlements,
    )
    .await
}

// One shared credential gate handles refresh, retries and the exact account for all native reads.
async fn read_with_grant<T: Send + 'static>(
    owner: Owner,
    gate: Arc<StoreGate>,
    read: impl Fn(&CollectionSession) -> Result<Option<T>, String> + Send + 'static,
) -> Result<Option<T>, String> {
    blocking(move || {
        let mut slots = gate.operation.lock().map_err(|_| BUSY)?;
        let retained = owner.retained(&mut slots)?;
        let Some(session) = retained.grant.as_mut() else {
            return Ok(None);
        };
        owner.admit()?;
        if retained.reconnect {
            return Err(RECONNECT.into());
        }
        let page = (|| {
            let refreshed = owner.refresh(session, &mut retained.pending_save, false)?;
            if let Some(page) = read(session)? {
                return Ok(page);
            }
            if refreshed {
                return Err(RECONNECT.into());
            }
            owner.refresh(session, &mut retained.pending_save, true)?;
            read(session)?.ok_or_else(|| RECONNECT.into())
        })();
        retained.reconnect = page
            .as_ref()
            .is_err_and(|error: &String| error == RECONNECT);
        owner.current(|| page.map(Some))
    })
    .await
}

#[tauri::command]
pub(crate) async fn tidal_status(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<bool, String> {
    tidal_connection_status(version, account, window, aede, credentials)
        .await
        .map(|status| status.connected)
}

#[tauri::command]
pub(crate) async fn tidal_connection_status(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<ConnectionStatus, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    let gate = credentials.0.clone();
    blocking(move || {
        let mut slots = gate.operation.lock().map_err(|_| BUSY)?;
        let retained = owner.retained(&mut slots)?;
        if retained.grant.is_some() {
            owner.admit()?;
        }
        owner.current(|| {
            Ok(ConnectionStatus {
                connected: retained.grant.is_some() && !retained.reconnect,
                client_id: retained
                    .grant
                    .as_ref()
                    .map(|grant| grant.client_id().to_owned())
                    .or_else(local_client_id)
                    .or_else(|| configured_client_id().map(str::to_owned)),
                reconnect: retained.reconnect,
            })
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn tidal_disconnect(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<(), String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account, UNAVAILABLE)?;
    let gate = credentials.0.clone();
    blocking(move || {
        let mut slots = gate.operation.lock().map_err(|_| BUSY)?;
        owner.delete()?;
        *owner.slot(&mut slots) = Some(owner.remember(None));
        gate.revision.fetch_add(1, Ordering::Release);
        Ok(())
    })
    .await
}

#[cfg(test)]
#[path = "library_tests.rs"]
mod tests;
