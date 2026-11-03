//! Current-owner admission around the narrow native OS alarm registry.
use tauri::State;
pub(crate) struct Alarms(pub std::sync::Mutex<phemios_core::os_alarms::Store>);
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn alarm_job(
    version: u32,
    source: String,
    session: String,
    id: String,
    at: Option<u64>,
    state: State<'_, crate::aede::Aede>,
    alarms: State<'_, std::sync::Arc<Alarms>>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let store = alarms.inner().clone();
    crate::aede::blocking(move || {
        crate::sessions::private_write(&held, &generation, &session, &client, || {
            store
                .0
                .lock()
                .map_err(|_| "Réveils système occupés.")?
                .change(origin, &client, &id, at)
        })
    })
    .await
}
