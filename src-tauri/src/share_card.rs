//! Fixed-name, bounded local listening-card export; no path crosses IPC.
use crate::aede::{Aede, blocking, bridge};
use tauri::State;
#[tauri::command]
pub(crate) async fn share_card_download(
    version: u32,
    bytes: Vec<u8>,
    state: State<'_, Aede>,
) -> Result<String, String> {
    bridge(version)?;
    let folder = state.downloads.clone();
    blocking(move || {
        phemios_core::download::publish_share_card(&folder, &bytes)
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
}
