//! Bounded statistics and interface-preference files through native dialogs only.
use crate::aede::{Aede, blocking, bridge, client, source};
use phemios_core::network::Client;
use std::{
    io::Write,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
#[tauri::command]
pub(crate) async fn statistics_export(
    version: u32,
    app: AppHandle,
    document: String,
    source: Option<String>,
    session: Option<String>,
    state: tauri::State<'_, Aede>,
) -> Result<Option<String>, String> {
    bridge(version)?;
    if document.len() > 4 * 1024 * 1024
        || !document.starts_with("\u{feff}\"section\";\"measure\";\"value\";\"unit\"\r\n")
        || document.contains('\0')
    {
        return Err("CSV invalide ou trop volumineux.".into());
    }
    let admission = session
        .map(|ticket| DocumentOwner::capture(&state, source.as_deref(), ticket))
        .transpose()?;
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("CSV", &["csv"])
            .set_file_name("phemios-statistics.csv")
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|_| "Destination CSV invalide.")?;
        publish_document(admission, &path, &document)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}
pub(super) fn write_document(path: &Path, document: &str) -> Result<(), String> {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    let folder = path.parent().ok_or("Fichier non enregistré.")?;
    let temporary = folder.join(format!(
        ".phemios-csv-{}-{}.tmp",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&temporary)
        .map_err(|_| "Fichier non enregistré.")?;
    let result = (|| {
        file.write_all(document.as_bytes())?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&temporary, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result.map_err(|_: std::io::Error| "Fichier non enregistré.".into())
}

#[cfg(test)]
#[path = "exports_tests.rs"]
mod tests;

const LEGACY_PREFERENCE_LIMIT: usize = 128 * 1024;
const PREFERENCE_LIMIT: usize = 12 * 1024 * 1024;
const PREFERENCE_KEYS: [&str; 9] = [
    "phemios.appearance",
    "phemios.navigation.v1",
    "phemios.tools.v1",
    "phemios.duration",
    "phemios.visualizer",
    "phemios.spectrum",
    "phemios.spectrum-style",
    "phemios.shortcuts.v1",
    "phemios.audio.v1",
];
// Native validates the complete private envelope; TypeScript also applies semantic preference parsers before review.
fn validate_preferences(document: &str) -> Result<bool, String> {
    if document.len() > PREFERENCE_LIMIT || document.contains('\0') {
        return Err("Sauvegarde des préférences invalide.".into());
    }
    let parsed: serde_json::Value =
        serde_json::from_str(document).map_err(|_| "Sauvegarde des préférences invalide.")?;
    let root = parsed
        .as_object()
        .ok_or("Sauvegarde des préférences invalide.")?;
    let values = parsed["values"]
        .as_object()
        .ok_or("Sauvegarde des préférences invalide.")?;
    if parsed["format"] != "phemios-preferences"
        || PREFERENCE_KEYS.iter().any(|key| !values.contains_key(*key))
        || values.keys().any(|key| {
            !PREFERENCE_KEYS.contains(&key.as_str())
                && !["phemios.keep-awake", "phemios.home.v1", "phemios.window.v1"]
                    .contains(&key.as_str())
        })
        || serde_json::to_vec(values)
            .map_err(|_| "Sauvegarde des préférences invalide.")?
            .len()
            > LEGACY_PREFERENCE_LIMIT
    {
        return Err("Sauvegarde des préférences invalide.".into());
    }
    let private = match parsed["version"].as_u64() {
        Some(1)
            if root.len() == 3
                && !root.contains_key("personal")
                && document.len() <= LEGACY_PREFERENCE_LIMIT =>
        {
            false
        }
        Some(2) if root.len() == 4 && root.contains_key("personal") => {
            phemios_core::personal_backup::validate(&parsed["personal"])?;
            true
        }
        _ => return Err("Sauvegarde des préférences invalide.".into()),
    };
    Ok(private)
}
#[tauri::command]
pub(crate) async fn preferences_import(
    version: u32,
    app: AppHandle,
) -> Result<Option<String>, String> {
    use std::io::Read;
    bridge(version)?;
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Phémios preferences", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|_| "Sauvegarde des préférences invalide.")?;
        let mut document = String::new();
        std::fs::File::open(path)
            .map_err(|_| "Sauvegarde des préférences illisible.")?
            .take((PREFERENCE_LIMIT + 1) as u64)
            .read_to_string(&mut document)
            .map_err(|_| "Sauvegarde des préférences illisible.")?;
        validate_preferences(&document)?;
        Ok(Some(document))
    })
    .await
}
#[tauri::command]
pub(crate) async fn preferences_export(
    version: u32,
    app: AppHandle,
    document: String,
    source: Option<String>,
    session: Option<String>,
    state: tauri::State<'_, crate::aede::Aede>,
) -> Result<Option<String>, String> {
    bridge(version)?;
    let private = validate_preferences(&document)?;
    let admission = if private {
        let ticket = session.ok_or("Session remplacée ou déconnectée. Reconnectez-vous.")?;
        Some(DocumentOwner::capture(&state, source.as_deref(), ticket)?)
    } else {
        None
    };
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Phémios preferences", &["json"])
            .set_file_name("phemios-preferences.json")
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|_| "Destination des préférences invalide.")?;
        publish_document(admission, &path, &document)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

// A native save dialog can stay open across a same-account login or source generation change.
struct DocumentOwner {
    session: Arc<Mutex<Option<Client>>>,
    generation: Arc<AtomicU64>,
    ticket: String,
    client: Client,
}

impl DocumentOwner {
    fn capture(state: &Aede, origin: Option<&str>, ticket: String) -> Result<Self, String> {
        let origin = origin.ok_or("Session remplacée ou déconnectée. Reconnectez-vous.")?;
        let owner = state.owner(source(Some(origin))?);
        let client = client(owner)?;
        crate::sessions::with_current(&owner.session, &owner.generation, &ticket, &client, || {
            Ok(())
        })?;
        Ok(Self {
            session: owner.session.clone(),
            generation: owner.generation.clone(),
            ticket,
            client,
        })
    }
}

fn publish_document(
    owner: Option<DocumentOwner>,
    path: &Path,
    document: &str,
) -> Result<(), String> {
    match owner {
        Some(owner) => crate::sessions::with_current(
            &owner.session,
            &owner.generation,
            &owner.ticket,
            &owner.client,
            || write_document(path, document),
        ),
        None => write_document(path, document),
    }
}
