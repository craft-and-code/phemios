//! Only the main account WebView may create an explicit public playback relay.
use phemios_core::media_proxy::MediaProxy;
use std::sync::Mutex;
use tauri::{State, WebviewWindow};
#[derive(Default)]
pub(crate) struct Proxies(Mutex<Vec<MediaProxy>>);
#[tauri::command]
pub(crate) async fn media_proxy_open(
    version: u32,
    source: String,
    session: String,
    address: String,
    window: WebviewWindow,
    state: State<'_, crate::aede::Aede>,
    proxies: State<'_, Proxies>,
) -> Result<String, String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Relais réservé à la fenêtre principale.".into());
    }
    let source = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(source))?;
    let held = state.owner(source).session.clone();
    let generation = state.owner(source).generation.clone();
    let proxy = crate::aede::blocking(move || {
        MediaProxy::start(&address, move || {
            crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()))
        })
    })
    .await?;
    let url = proxy.url().to_string();
    let mut entries = proxies
        .0
        .lock()
        .map_err(|_| "Relais des médias indisponible.")?;
    if entries.len() == 4 {
        entries.remove(0);
    }
    entries.push(proxy);
    Ok(url)
}
#[tauri::command]
pub(crate) fn media_proxy_close(
    version: u32,
    url: String,
    window: WebviewWindow,
    proxies: State<'_, Proxies>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Relais réservé à la fenêtre principale.".into());
    }
    proxies
        .0
        .lock()
        .map_err(|_| "Relais des médias indisponible.")?
        .retain(|p| p.url() != url);
    Ok(())
}
