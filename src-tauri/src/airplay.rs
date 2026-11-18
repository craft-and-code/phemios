//! AirPlay uses the Mac's paired CoreAudio route and window sharing, outside the audio callback.
use serde::Deserialize;
use serde_json::Value;
use std::ffi::{CString, c_char};

unsafe extern "C" {
    fn phemios_is_airplay_output(uid: *const c_char) -> bool;
    fn phemios_open_airplay_settings(display: bool) -> bool;
}

pub(crate) fn annotate_outputs(outputs: &mut Value) {
    if let Some(rows) = outputs.as_array_mut() {
        for row in rows {
            if let Some(uid) = row["id"].as_str().and_then(|id| id.strip_prefix("coreaudio:"))
                && let Ok(uid) = CString::new(uid)
                // SAFETY: the native function reads this live NUL-terminated UID synchronously.
                && unsafe { phemios_is_airplay_output(uid.as_ptr()) }
            {
                row["airplay"] = Value::Bool(true);
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Pane {
    Sound,
    Displays,
}

#[tauri::command]
pub(crate) fn airplay_settings(
    version: u32,
    pane: Pane,
    window: tauri::Window,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    // Synchronous Tauri commands run on the main thread. Only these two fixed panes can open.
    if window.label() == "main"
        // SAFETY: a scalar selects one of two constant URLs; no pointers cross the boundary.
        && unsafe { phemios_open_airplay_settings(matches!(pane, Pane::Displays)) }
    {
        Ok(())
    } else {
        Err("Impossible d’ouvrir les réglages AirPlay du Mac.".into())
    }
}
