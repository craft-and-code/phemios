//! One explicit desktop TIDAL authorization at a time, with a cancellable loopback owner.

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use tauri::{State, Window, ipc::Channel};

#[cfg(target_os = "macos")]
pub(crate) mod library;

type Pending = Option<(u32, Arc<AtomicBool>)>;

#[derive(Default)]
pub(crate) struct ConnectionTest(Arc<Mutex<Pending>>);

const UNAVAILABLE: &str = "Le test de connexion TIDAL est indisponible.";

#[tauri::command]
pub(crate) fn tidal_test_start(
    version: u32,
    request_id: u32,
    client_id: String,
    result: Channel<Option<String>>,
    window: Window,
    state: State<'_, ConnectionTest>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    check_window(&window)?;
    launch(&state, request_id, client_id, result, |test, cancelled| {
        test.run(cancelled)
    })
}

pub(super) fn check_window(window: &Window) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err(UNAVAILABLE.into())
    }
}

pub(super) fn launch(
    state: &ConnectionTest,
    request_id: u32,
    client_id: String,
    result: Channel<Option<String>>,
    work: impl FnOnce(phemios_core::tidal_auth::ConnectionTest, &dyn Fn() -> bool) -> Result<(), String>
    + Send
    + 'static,
) -> Result<(), String> {
    let mut pending = state.0.lock().map_err(|_| UNAVAILABLE)?;
    if pending.is_some() {
        return Err("Un test de connexion TIDAL est déjà en cours.".into());
    }
    let test = phemios_core::tidal_auth::ConnectionTest::bind(client_id)?;
    let cancelled = Arc::new(AtomicBool::new(false));
    *pending = Some((request_id, cancelled.clone()));

    let owner = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let answer = work(test, &|| cancelled.load(Ordering::Acquire));
        let mut pending = match owner.lock() {
            Ok(held) => held,
            Err(_) => {
                let _ = result.send(Some(UNAVAILABLE.into()));
                return;
            }
        };
        *pending = None;
        drop(pending);
        let _ = result.send(answer.err());
    });
    Ok(())
}

#[tauri::command]
pub(crate) fn tidal_test_cancel(
    version: u32,
    request_id: u32,
    window: Window,
    state: State<'_, ConnectionTest>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    check_window(&window)?;
    if let Some((active, cancelled)) = state.0.lock().map_err(|_| UNAVAILABLE)?.as_ref()
        && *active == request_id
    {
        cancelled.store(true, Ordering::Release);
    }
    Ok(())
}
