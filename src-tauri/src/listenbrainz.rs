//! ListenBrainz credentials and deliveries retain exact native source and session admission.
use phemios_core::listenbrainz::{Change, Store};
use serde_json::Value;
use std::sync::{Arc, Mutex};
use tauri::State;
pub(crate) struct ListenBrainz(pub Mutex<Store>);
#[tauri::command]
pub(crate) async fn listenbrainz(
    version: u32,
    source: String,
    session: String,
    change: Change,
    state: State<'_, crate::aede::Aede>,
    service: State<'_, Arc<ListenBrainz>>,
) -> Result<Value, String> {
    crate::aede::bridge(version)?;
    let source = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(source))?;
    let held = state.owner(source).session.clone();
    let generation = state.owner(source).generation.clone();
    let service = service.inner().clone();
    crate::aede::blocking(move || {
        // One optional worker per App bounds provider requests; audio never takes this lock.
        let mut store = service
            .0
            .lock()
            .map_err(|_| "ListenBrainz est occupé. Réessayez dans un instant.")?;
        let current =
            || crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()));
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| "Horloge indisponible.")?
            .as_secs();
        let grants = matches!(
            &change,
            Change::SaveToken { .. } | Change::SetEnabled { enabled: true }
        );
        store.execute(source, &client, change, now, current, |store, document| {
            if grants {
                crate::sessions::private_write(&held, &generation, &session, &client, || {
                    store.publish(source, &client, document)
                })
            } else {
                // Opt-out and receipts stay available without another network request.
                // Collection and disclosure already rechecked live Aède admission.
                crate::sessions::with_current(&held, &generation, &session, &client, || {
                    store.publish(source, &client, document)
                })
            }
        })
    })
    .await
}
