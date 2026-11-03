//! A bounded close handshake lets the UI persist the final acknowledged playback clock.
use std::sync::{
    Mutex,
    atomic::{AtomicBool, AtomicU64, Ordering},
};
use tauri::{AppHandle, Manager, State, ipc::Channel};
#[derive(Default)]
pub(crate) struct Close {
    listener: Mutex<Option<(u64, Channel<u64>)>>,
    sequence: AtomicU64,
    pending: AtomicU64,
    allowed: AtomicBool,
}
impl Close {
    fn complete(&self, ticket: u64) -> bool {
        if ticket == 0
            || self
                .pending
                .compare_exchange(ticket, 0, Ordering::SeqCst, Ordering::SeqCst)
                .is_err()
        {
            return false;
        }
        self.allowed.store(true, Ordering::SeqCst);
        true
    }
    pub(crate) fn request(&self, app: &AppHandle) -> bool {
        if self.allowed.load(Ordering::SeqCst) {
            return false;
        }
        // A repeated explicit close is a force-close; an absent/broken UI never traps the user.
        if self.pending.load(Ordering::SeqCst) != 0 {
            self.allowed.store(true, Ordering::SeqCst);
            return false;
        }
        let Ok(listener) = self.listener.lock() else {
            return false;
        };
        let Some((_, channel)) = listener.as_ref() else {
            return false;
        };
        let ticket = self.sequence.fetch_add(1, Ordering::SeqCst) + 1;
        self.pending.store(ticket, Ordering::SeqCst);
        if channel.send(ticket).is_err() {
            self.pending.store(0, Ordering::SeqCst);
            return false;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(5));
            let state = app.state::<Close>();
            if state.pending.load(Ordering::SeqCst) == ticket {
                state.allowed.store(true, Ordering::SeqCst);
                app.exit(0);
            }
        });
        true
    }
}
#[tauri::command]
pub(crate) fn playback_close_listen(
    version: u32,
    channel: Channel<u64>,
    state: State<'_, Close>,
) -> Result<u64, String> {
    crate::aede::bridge(version)?;
    let ticket = state.sequence.fetch_add(1, Ordering::SeqCst) + 1;
    *state
        .listener
        .lock()
        .map_err(|_| "Fermeture indisponible.")? = Some((ticket, channel));
    Ok(ticket)
}
#[tauri::command]
pub(crate) fn playback_close_unlisten(
    version: u32,
    ticket: u64,
    state: State<'_, Close>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    let mut listener = state
        .listener
        .lock()
        .map_err(|_| "Fermeture indisponible.")?;
    if listener
        .as_ref()
        .is_some_and(|(current, _)| *current == ticket)
    {
        *listener = None;
    }
    Ok(())
}
#[tauri::command]
pub(crate) fn playback_finish_close(
    version: u32,
    ticket: u64,
    app: AppHandle,
    state: State<'_, Close>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if !state.complete(ticket) {
        return Err("Demande de fermeture périmée.".into());
    }
    app.exit(0);
    Ok(())
}

#[cfg(test)]
#[path = "playback_close_tests.rs"]
mod tests;
