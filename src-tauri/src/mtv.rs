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
