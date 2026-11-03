//! Calendar secrets are selected by trusted native identity, never by a caller-supplied account id.
use serde_json::Value;
use tauri::State;
pub(crate) struct Calendars(pub std::sync::Mutex<phemios_core::calendar::Store>);
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn calendar_sources(
    version: u32,
    source: String,
    session: String,
    id: Option<u64>,
    name: Option<String>,
    url: Option<String>,
    state: State<'_, crate::aede::Aede>,
    calendars: State<'_, std::sync::Arc<Calendars>>,
) -> Result<Value, String> {
    crate::aede::bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let store = calendars.inner().clone();
    crate::aede::blocking(move || {
        let work = || {
            let store = store.0.lock().map_err(|_| "Calendriers occupés.")?;
            if id.is_some() || name.is_some() || url.is_some() {
                store.change(
                    origin,
                    &client,
                    id,
                    name.as_deref().unwrap_or(""),
                    url.as_deref().unwrap_or(""),
                )
            } else {
                store.list(origin, &client)
            }
        };
        if id.is_some() || name.is_some() || url.is_some() {
            crate::sessions::private_write(&held, &generation, &session, &client, work)
        } else {
            crate::sessions::with_current(&held, &generation, &session, &client, work)
        }
    })
    .await
}
#[tauri::command]
pub(crate) async fn calendar_feed(
    version: u32,
    source: String,
    session: String,
    id: u64,
    state: State<'_, crate::aede::Aede>,
    calendars: State<'_, std::sync::Arc<Calendars>>,
) -> Result<String, String> {
    crate::aede::bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let store = calendars.inner().clone();
    crate::aede::blocking(move || {
        let url = crate::sessions::with_current(&held, &generation, &session, &client, || {
            store
                .0
                .lock()
                .map_err(|_| "Calendriers occupés.")?
                .selected_url(origin, &client, id)
        })?;
        crate::sessions::scoped_dispatch(&held, &generation, Some(&session), &client, || {
            phemios_core::calendar::read_feed(&url)
        })
    })
    .await
}
