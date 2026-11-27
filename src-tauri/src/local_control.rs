//! Route private MCP transport requests into the main window's existing player.
use phemios_core::local_control::{Request, Server};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::BTreeMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
        mpsc,
    },
    time::Duration,
};
use tauri::{AppHandle, Manager, State, WebviewWindow, ipc::Channel};
type Reply = Result<Value, String>;
#[derive(Default)]
pub(crate) struct Control {
    sequence: AtomicU64,
    registration: AtomicU64,
    server: Mutex<Option<(u64, Server)>>,
    pending: Mutex<BTreeMap<u64, mpsc::SyncSender<Reply>>>,
}
#[derive(Clone, Serialize)]
pub(crate) struct Event {
    registration: u64,
    ticket: u64,
    request: Request,
}
impl Control {
    fn retire(&self, registration: u64) -> Result<(), String> {
        let mut server = self.server.lock().map_err(|_| "Player relay unavailable")?;
        if server
            .as_ref()
            .is_none_or(|(current, _)| *current != registration)
            || self.registration.load(Ordering::SeqCst) != registration
        {
            return Ok(());
        }
        // Publication and retirement share this lock: an old unlisten cannot
        // advance its ticket, wait for a successor, then remove that successor.
        self.registration.fetch_add(1, Ordering::SeqCst);
        self.reject_pending();
        let retired = server.take();
        drop(server);
        drop(retired);
        Ok(())
    }
    fn reject_pending(&self) {
        if let Ok(mut pending) = self.pending.lock() {
            for (_, reply) in std::mem::take(&mut *pending) {
                let _ = reply.send(Err("Player registration replaced".into()));
            }
        }
    }
}
fn main_window(window: &WebviewWindow) -> Result<(), String> {
    (window.label() == "main")
        .then_some(())
        .ok_or_else(|| "Only the main window may own player control".into())
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn local_control_listen(
    version: u32,
    session: String,
    source: Option<String>,
    channel: Channel<Event>,
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, crate::aede::Aede>,
    control: State<'_, Arc<Control>>,
) -> Result<u64, String> {
    crate::aede::bridge(version)?;
    main_window(&window)?;
    let owner = state.owner(crate::aede::source(Some(
        source.as_deref().unwrap_or("local"),
    ))?);
    let client = crate::aede::client(owner)?;
    if !matches!(
        client.account()["account"]["role"].as_str(),
        Some("admin" | "user")
    ) {
        return Err("Player control requires a playback account".into());
    }
    let held = owner.session.clone();
    let generation = owner.generation.clone();
    let catalogue = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("local-engine/engine");
    let path = catalogue.join("phemios-player.json");
    let control = control.inner().clone();
    crate::aede::blocking(move || {
        crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()))?;
        let mut server = control
            .server
            .lock()
            .map_err(|_| "Player relay unavailable")?;
        let registration = control.registration.fetch_add(1, Ordering::SeqCst) + 1;
        control.reject_pending();
        drop(server.take());
        let relay = Arc::downgrade(&control);
        let current_client = client.clone();
        let current_held = held.clone();
        let current_generation = generation.clone();
        let ticket_session = session.clone();
        let listener = Server::start(
            path,
            catalogue,
            Arc::new(move |request| {
                let relay = relay.upgrade().ok_or("Player relay closed")?;
                if relay.registration.load(Ordering::SeqCst) != registration {
                    return Err("Player registration expired".into());
                }
                let ticket = relay.sequence.fetch_add(1, Ordering::SeqCst) + 1;
                let (reply, response) = mpsc::sync_channel(1);
                {
                    let mut pending = relay
                        .pending
                        .lock()
                        .map_err(|_| "Player relay unavailable")?;
                    if relay.registration.load(Ordering::SeqCst) != registration {
                        return Err("Player registration expired".into());
                    }
                    pending.insert(ticket, reply);
                }
                let sent = crate::sessions::with_current(
                    &current_held,
                    &current_generation,
                    &ticket_session,
                    &current_client,
                    || {
                        channel
                            .send(Event {
                                registration,
                                ticket,
                                request,
                            })
                            .map_err(|_| "Player window unavailable".into())
                    },
                );
                let result = sent
                    .and_then(|()| {
                        response.recv_timeout(Duration::from_secs(20)).map_err(|_| {
                            "Player acknowledgement timed out; inspect status before retrying"
                                .into()
                        })
                    })
                    .and_then(|reply| reply);
                relay
                    .pending
                    .lock()
                    .map_err(|_| "Player relay unavailable")?
                    .remove(&ticket);
                if relay.registration.load(Ordering::SeqCst) != registration {
                    return Err("Player registration expired".into());
                }
                crate::sessions::with_current(
                    &current_held,
                    &current_generation,
                    &ticket_session,
                    &current_client,
                    || result,
                )
            }),
        )?;
        crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()))?;
        *server = Some((registration, listener));
        Ok(registration)
    })
    .await
}
#[tauri::command]
pub(crate) async fn local_control_unlisten(
    version: u32,
    registration: u64,
    window: WebviewWindow,
    control: State<'_, Arc<Control>>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    main_window(&window)?;
    let control = control.inner().clone();
    crate::aede::blocking(move || control.retire(registration)).await
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) fn local_control_reply(
    version: u32,
    registration: u64,
    ticket: u64,
    result: Option<Value>,
    error: Option<String>,
    window: WebviewWindow,
    control: State<'_, Arc<Control>>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    main_window(&window)?;
    if control.registration.load(Ordering::SeqCst) != registration {
        return Err("Player registration expired".into());
    }
    let reply = match (result, error) {
        (Some(value), None) if value.to_string().len() <= 16_384 => Ok(value),
        (None, Some(error)) if error.len() <= 2048 => Err(error),
        _ => return Err("Invalid player acknowledgement".into()),
    };
    control
        .pending
        .lock()
        .map_err(|_| "Player relay unavailable")?
        .remove(&ticket)
        .ok_or("Player command expired")?
        .send(reply)
        .map_err(|_| "Player command expired".into())
}

#[cfg(test)]
#[path = "local_control_tests.rs"]
mod tests;
