//! Diagnostics expose sanitized metadata through fixed commands and native save dialogs.
use crate::aede::{blocking, bridge};
use phemios_core::diagnostics::Journal;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
pub(crate) struct Diagnostics(Result<Journal, String>);
pub(crate) fn install(app: &AppHandle) {
    let result = app
        .path()
        .app_log_dir()
        .map_err(|_| "Dossier des journaux indisponible.".to_owned())
        .and_then(|root| {
            let embedded: Value = serde_json::from_str(include_str!("../binaries/versions.json"))
                .map_err(|_| "Versions du diagnostic indisponibles.")?;
            Journal::install(
                root.join("diagnostics"),
                env!("CARGO_PKG_VERSION"),
                &embedded,
            )
        });
    if result.is_ok() {
        let previous = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |information| {
            if let Some(location) = information.location() {
                phemios_core::diagnostics::native_panic(location.file(), location.line());
            }
            previous(information);
        }));
    }
    app.manage(Diagnostics(result));
    phemios_core::diagnostics::lifecycle("startup");
}
#[tauri::command]
pub(crate) fn diagnostic_status(
    version: u32,
    state: State<'_, Diagnostics>,
) -> Result<Value, String> {
    bridge(version)?;
    Ok(match &state.0 {
        Ok(journal) => journal.status(),
        Err(error) => {
            serde_json::json!({"available":false,"incomplete":true,"dropped":0,"error":error})
        }
    })
}
#[tauri::command]
pub(crate) fn diagnostic_event(
    version: u32,
    command: String,
    outcome: String,
    elapsed_ms: u64,
    error_kind: Option<String>,
    file: Option<String>,
    line: Option<u32>,
    column: Option<u32>,
) -> Result<(), String> {
    bridge(version)?;
    match command.as_str() {
        "frontend_error" | "unhandled_rejection" => {
            phemios_core::diagnostics::lifecycle(&command);
            phemios_core::diagnostics::frontend(
                error_kind.as_deref().unwrap_or(""),
                file.as_deref().unwrap_or(""),
                line.unwrap_or(0),
                column.unwrap_or(0),
            );
        }
        _ => phemios_core::diagnostics::ipc(&command, &outcome, elapsed_ms),
    }
    Ok(())
}
#[tauri::command]
pub(crate) async fn diagnostic_export(
    version: u32,
    app: AppHandle,
    state: State<'_, Diagnostics>,
) -> Result<bool, String> {
    bridge(version)?;
    let journal = state.0.as_ref().map_err(Clone::clone)?.clone();
    blocking(move || {
        let document = journal.export()?;
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("JSON", &["json"])
            .set_file_name("phemios-diagnostic.json")
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file
            .into_path()
            .map_err(|_| "Destination du diagnostic invalide.")?;
        crate::exports::write_document(&path, &document)?;
        Ok(true)
    })
    .await
}
#[tauri::command]
pub(crate) async fn diagnostic_clear(
    version: u32,
    state: State<'_, Diagnostics>,
) -> Result<(), String> {
    bridge(version)?;
    let journal = state.0.as_ref().map_err(Clone::clone)?.clone();
    blocking(move || journal.clear()).await
}

pub(crate) fn shutdown(app: &AppHandle) {
    phemios_core::diagnostics::lifecycle("shutdown");
    if let Ok(journal) = &app.state::<Diagnostics>().0 {
        let _ = journal.flush();
    }
}

#[tauri::command]
pub(crate) async fn diagnostic_tail(
    version: u32,
    state: State<'_, Diagnostics>,
) -> Result<Value, String> {
    bridge(version)?;
    let journal = state.0.as_ref().map_err(Clone::clone)?.clone();
    blocking(move || journal.tail()).await
}
