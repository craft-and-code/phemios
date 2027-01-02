//! The interface language for the few texts drawn by the system instead of the web view.
use std::sync::atomic::{AtomicBool, Ordering};

/// English until the interface has restored its preferences.
static DIALOGS: DialogLanguage = DialogLanguage(AtomicBool::new(false));

struct DialogLanguage(AtomicBool);

impl DialogLanguage {
    fn set(&self, language: &str) -> Result<bool, String> {
        let french = is_french(language)?;
        self.0.store(french, Ordering::Relaxed);
        Ok(french)
    }

    fn text(&self, french: &'static str, english: &'static str) -> &'static str {
        if self.0.load(Ordering::Relaxed) {
            french
        } else {
            english
        }
    }
}

/// Store the selected language and update the macOS menu bar without a restart. A synchronous
/// command runs on the main thread and in call order, so the last selected language always wins.
#[tauri::command]
pub(crate) fn interface_language(
    version: u32,
    language: &str,
    app: tauri::AppHandle,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    let french = DIALOGS.set(language)?;
    #[cfg(target_os = "macos")]
    crate::menu::apply(&app, french).map_err(|error| error.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, french);
    Ok(())
}

/// Whether French is selected, for a window owned by another process.
pub(crate) fn french() -> bool {
    DIALOGS.0.load(Ordering::Relaxed)
}

/// Pick a system dialog or window text in the selected language.
pub(crate) fn text(french: &'static str, english: &'static str) -> &'static str {
    DIALOGS.text(french, english)
}

fn is_french(language: &str) -> Result<bool, String> {
    match language {
        "fr" => Ok(true),
        "en" => Ok(false),
        _ => Err("Préférences invalides.".into()),
    }
}

#[cfg(test)]
#[path = "language_tests.rs"]
mod tests;
