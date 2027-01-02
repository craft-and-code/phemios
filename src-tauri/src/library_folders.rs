//! Exact-owner, local-engine-only OS handoff. No arbitrary path crosses IPC.
use crate::aede::{self, Aede};
use tauri::State;
#[tauri::command]
pub(crate) async fn library_folder_action(
    version: u32,
    id: String,
    action: String,
    source: String,
    expected_session: String,
    state: State<'_, Aede>,
) -> Result<(), String> {
    aede::bridge(version)?;
    if source != "local" || !matches!(action.as_str(), "open" | "reveal" | "reveal-file") {
        return Err("Cette action système nécessite un fichier de la bibliothèque locale.".into());
    }
    let owner = state.owner(phemios_core::federation::Source::Local);
    let client = aede::client(owner)?;
    let session = owner.session.clone();
    let generation = owner.generation.clone();
    let engine = state.engine.clone();
    aede::blocking(move || {
        let current = || {
            crate::sessions::scoped_dispatch(
                &session,
                &generation,
                Some(&expected_session),
                &client,
                || Ok(()),
            )
        };
        phemios_core::library_files::request(
            &client,
            &id,
            action != "open",
            action == "reveal-file",
            || {
                engine
                    .lock()
                    .map_err(|_| "Moteur local occupé.")?
                    .library_roots()
            },
            current,
        )
    })
    .await
}

/// Save an opaque current library file; the native host selects the destination.
#[tauri::command]
pub(crate) async fn library_folder_download(
    version: u32,
    id: String,
    source: String,
    expected_session: String,
    state: State<'_, Aede>,
) -> Result<String, String> {
    aede::bridge(version)?;
    let source = aede::source(Some(&source))?;
    let owner = state.owner(source);
    let client = aede::client(owner)?;
    let session = owner.session.clone();
    let generation = owner.generation.clone();
    let folder = state.downloads.clone();
    aede::blocking(move || {
        crate::sessions::scoped_dispatch(
            &session,
            &generation,
            Some(&expected_session),
            &client,
            || {
                let path = phemios_core::folder_download::download(
                    &client,
                    &folder,
                    &id,
                    || {
                        crate::sessions::with_current(
                            &session,
                            &generation,
                            &expected_session,
                            &client,
                            || Ok(()),
                        )
                    },
                    |publish| {
                        crate::sessions::with_current(
                            &session,
                            &generation,
                            &expected_session,
                            &client,
                            publish,
                        )
                    },
                )?;
                Ok(path.to_string_lossy().into_owned())
            },
        )
    })
    .await
}
