//! Serialize source-start admission with the same mutex used by capture's confirmed Halt.
use std::sync::{Mutex, MutexGuard};
pub(super) fn lock<T>(
    slot: &Mutex<T>,
    admit: impl FnOnce() -> Result<(), String>,
) -> Result<MutexGuard<'_, T>, String> {
    let guard = slot
        .lock()
        .map_err(|_| "Lecteur indisponible.".to_string())?;
    admit()?;
    Ok(guard)
}
#[cfg(test)]
#[path = "worker_admission_tests.rs"]
mod tests;
