//! Public player bootstrap has no catalogue, filesystem-selection or account capability.
use std::sync::{Arc, Mutex};
use tauri::State;
#[derive(Default)]
pub(crate) struct Player(pub(crate) Arc<Mutex<Option<phemios_core::mtv_player::Page>>>);
#[tauri::command]
pub(crate) async fn mtv_player_open(
    version: u32,
    state: State<'_, Player>,
) -> Result<String, String> {
    crate::aede::bridge(version)?;
    let state = state.0.clone();
    crate::aede::blocking(move || {
        let mut held = state.lock().map_err(|_| "Lecteur MTV indisponible.")?;
        let page = phemios_core::mtv_player::Page::start()?;
        let url = page.url().to_owned();
        *held = Some(page);
        Ok(url)
    })
    .await
}
#[tauri::command]
pub(crate) async fn mtv_player_close(
    version: u32,
    url: String,
    state: State<'_, Player>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    let state = state.0.clone();
    crate::aede::blocking(move || {
        let mut held = state.lock().map_err(|_| "Lecteur MTV indisponible.")?;
        if held.as_ref().is_some_and(|page| page.url() == url) {
            *held = None;
        }
        Ok(())
    })
    .await
}

/// A fresh related public-player window has no account IPC capability.
pub(crate) fn window_label(key: &str) -> Result<String, String> {
    if key.len() != 32 || !key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Identité de la fenêtre MTV invalide.".into());
    }
    Ok(format!("mtv-{key}"))
}
/// WebKit applies navigation admission to subframes too; admit only this public page and official embeds.
pub(crate) fn navigation_allowed(
    url: &tauri::Url,
    document: &tauri::Url,
    page: Option<&str>,
) -> bool {
    if url.as_str() == "about:blank" || url == document || page == Some(url.as_str()) {
        return true;
    }
    let Some(id) = url.path().strip_prefix("/embed/") else {
        return false;
    };
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(
            url.host_str(),
            Some("www.youtube.com" | "www.youtube-nocookie.com")
        )
        && url.port().is_none()
        && (id.is_empty()
            || (id.len() == 11
                && id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))))
}
fn owned_window(
    version: u32,
    key: &str,
    window: &tauri::Window,
) -> Result<Option<tauri::WebviewWindow>, String> {
    use tauri::Manager;
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    Ok(window.app_handle().get_webview_window(&window_label(key)?))
}
#[tauri::command]
pub(crate) fn mtv_window_close(
    version: u32,
    key: String,
    window: tauri::Window,
) -> Result<(), String> {
    if let Some(target) = owned_window(version, &key, &window)? {
        target.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub(crate) fn mtv_window_focus(
    version: u32,
    key: String,
    window: tauri::Window,
) -> Result<(), String> {
    if let Some(target) = owned_window(version, &key, &window)? {
        target.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(())
}
#[cfg(test)]
#[path = "mtv_tests.rs"]
mod tests;
