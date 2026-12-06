//! Account-scoped AirPlay pairing. Network/vault IO never holds the renderer's session lock.
use crate::aede::{Aede, blocking, bridge, client, source};
use aede_devices::airplay::{Credentials, Pairing, Receiver};
use phemios_core::{airplay_store::Store, federation::Source, network::Client, playback::Player};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::State;
#[derive(Clone)]
pub(super) struct Owner {
    pub(super) source: Source,
    client: Client,
    session: Arc<Mutex<Option<Client>>>,
    generation: Arc<AtomicU64>,
    ticket: String,
}
impl Owner {
    fn capture(state: &Aede, origin: Source, ticket: Option<&str>) -> Result<Self, String> {
        let state = state.owner(origin);
        let client = client(state)?;
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("Connectez-vous à votre compte pour choisir un récepteur AirPlay.".into());
        }
        let owner = Self {
            source: origin,
            client,
            session: state.session.clone(),
            generation: state.generation.clone(),
            ticket: ticket.ok_or("Session AirPlay manquante.")?.into(),
        };
        owner.check()?;
        Ok(owner)
    }
    pub(super) fn check(&self) -> Result<(), String> {
        self.admit(|| Ok(()))
    }
    fn admit<T>(&self, work: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        crate::sessions::with_current(
            &self.session,
            &self.generation,
            &self.ticket,
            &self.client,
            work,
        )
    }
    fn same(&self, other: &Self) -> bool {
        self.source == other.source
            && self.ticket == other.ticket
            && self.client.same_session(&other.client)
    }
    /// Bind the receiver grant to the PCM owner actually captured after source selection.
    pub(super) fn matches_pcm(
        &self,
        source: Source,
        ticket: &str,
        client: &Client,
    ) -> Result<(), String> {
        self.check()?;
        if self.source != source || self.ticket != ticket || !self.client.same_session(client) {
            return Err("Le compte de la lecture a changé. Choisissez à nouveau le récepteur depuis cette source.".into());
        }
        Ok(())
    }
    pub(super) fn matches_playback(&self, state: &Aede, player: &Player) -> Result<(), String> {
        self.check()?;
        let origin = if let Some(scope) = player.active_media_scope()? {
            source(scope.split_once(':').map(|s| s.0))?
        } else {
            *state
                .playback_source
                .lock()
                .map_err(|_| "Source audio indisponible.")?
        };
        if origin != self.source || !client(state.owner(origin))?.same_session(&self.client) {
            return Err("Le compte de la lecture a changé. Choisissez à nouveau le récepteur depuis cette source.".into());
        }
        Ok(())
    }
}
struct Discovery {
    owner: Owner,
    at: Instant,
    receivers: Vec<Receiver>,
}
struct Pending {
    ticket: String,
    receiver: Receiver,
    owner: Owner,
    cancelled: Arc<AtomicBool>,
    at: Instant,
    pairing: Option<Pairing>,
    credentials: Option<Credentials>,
}
impl Drop for Pending {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Release);
    }
}
#[derive(Default)]
struct Selection {
    discovery: Option<Discovery>,
    pending: Option<Pending>,
}
impl Selection {
    fn offered_receiver(
        &self,
        owner: &Owner,
        identity: &str,
        endpoint: &str,
    ) -> Result<Receiver, String> {
        self.discovery
            .as_ref()
            .filter(|d| d.owner.same(owner))
            .and_then(|d| {
                d.receivers
                    .iter()
                    .find(|r| r.identity == identity && r.endpoint == endpoint)
            })
            .cloned()
            .ok_or_else(|| "Actualisez puis choisissez un récepteur AirPlay détecté.".into())
    }
    /// A saved association may reverify its own previously discovered endpoint; new pairing stays fresh.
    fn admit_receiver(
        &self,
        owner: &Owner,
        identity: &str,
        endpoint: &str,
        saved_pairing: bool,
    ) -> Result<Receiver, String> {
        owner.check()?;
        let receiver = self.offered_receiver(owner, identity, endpoint)?;
        if !saved_pairing
            && !self
                .discovery
                .as_ref()
                .is_some_and(|d| d.at.elapsed() < Duration::from_secs(120))
        {
            return Err("Actualisez puis choisissez un récepteur AirPlay détecté.".into());
        }
        Ok(receiver)
    }
}
/// One main-window discovery/selection and the existing account-private credential vault.
pub(crate) struct Routing {
    store: Mutex<Store>,
    selection: Mutex<Selection>,
}
impl Routing {
    pub(crate) fn new(
        root: std::path::PathBuf,
        codec: Arc<phemios_core::secret_storage::Codec>,
    ) -> Self {
        Self {
            store: Mutex::new(Store::new(root, codec)),
            selection: Mutex::new(Selection::default()),
        }
    }
    /// Capture only an explicitly selected and verified receiver belonging to the actual renderer.
    pub(super) fn ready(
        &self,
        endpoint: &str,
        state: &Aede,
        player: &Player,
    ) -> Result<Ready, String> {
        let ready = {
            let selection = self
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?;
            let pending = selection
                .pending
                .as_ref()
                .filter(|p| {
                    p.receiver.endpoint == endpoint
                        && p.at.elapsed() < Duration::from_secs(120)
                        && !p.cancelled.load(Ordering::Acquire)
                })
                .ok_or("Sélection AirPlay expirée. Choisissez à nouveau le récepteur.")?;
            Ready {
                owner: pending.owner.clone(),
                receiver: pending.receiver.clone(),
                credentials: pending
                    .credentials
                    .clone()
                    .ok_or("Associez le récepteur AirPlay avant le partage.")?,
            }
        };
        ready.owner.matches_playback(state, player)?;
        Ok(ready)
    }
}
pub(super) struct Ready {
    pub(super) owner: Owner,
    pub(super) receiver: Receiver,
    pub(super) credentials: Credentials,
}
#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum Action {
    Discover,
    Prepare { identity: String, endpoint: String },
    Pair { ticket: String, pin: String },
    Cancel { ticket: String },
    Forget { ticket: String },
}
fn nonce() -> Result<String, String> {
    let mut bytes = phemios_core::secret_storage::generate_key()?;
    let value = bytes[..16].iter().map(|b| format!("{b:02x}")).collect();
    bytes.fill(0);
    Ok(value)
}
fn current<'a>(
    selection: &'a mut Selection,
    ticket: &str,
    owner: &Owner,
) -> Result<&'a mut Pending, String> {
    owner.check()?;
    let pending = selection
        .pending
        .as_mut()
        .filter(|p| {
            p.ticket == ticket
                && p.owner.same(owner)
                && p.at.elapsed() < Duration::from_secs(120)
                && !p.cancelled.load(Ordering::Acquire)
        })
        .ok_or("Association AirPlay expirée. Resélectionnez le récepteur.")?;
    Ok(pending)
}
#[tauri::command]
pub(crate) async fn airplay_receiver(
    version: u32,
    action: Action,
    source: Option<String>,
    expected_session: Option<String>,
    state: State<'_, Aede>,
    routing: State<'_, Arc<Routing>>,
    window: tauri::Window,
) -> Result<Value, String> {
    bridge(version)?;
    if window.label() != "main" || !crate::presentation::available() {
        return Err("Sélecteur AirPlay indisponible.".into());
    }
    let routing = routing.inner().clone();
    if let Action::Cancel { ticket } = action {
        let mut selection = routing
            .selection
            .lock()
            .map_err(|_| "Sélection AirPlay indisponible.")?;
        if selection
            .pending
            .as_ref()
            .is_some_and(|p| p.ticket == ticket)
        {
            selection.pending = None;
        }
        return Ok(json!({}));
    }
    let owner = Owner::capture(
        &state,
        crate::aede::source(source.as_deref())?,
        expected_session.as_deref(),
    )?;
    blocking(move || match action {
        Action::Discover => {
            let bind = crate::presentation::interface(None)?;
            let receivers = aede_devices::airplay::discover(bind)?;
            owner.check()?;
            let result = json!({"items":receivers});
            routing
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?
                .discovery = Some(Discovery {
                owner,
                at: Instant::now(),
                receivers,
            });
            Ok(result)
        }
        Action::Prepare { identity, endpoint } => {
            let ticket = nonce()?;
            let cancelled = Arc::new(AtomicBool::new(false));
            // Read only a native-offered endpoint before consulting its account-private association.
            let receiver = routing
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?
                .offered_receiver(&owner, &identity, &endpoint)?;
            let mut stored = routing
                .store
                .lock()
                .map_err(|_| "Coffre AirPlay indisponible.")?
                .get(owner.source, &owner.client, &receiver.identity)?;
            let admission = (|| {
                let mut selection = routing
                    .selection
                    .lock()
                    .map_err(|_| "Sélection AirPlay indisponible.")?;
                let receiver =
                    selection.admit_receiver(&owner, &identity, &endpoint, stored.is_some())?;
                selection.pending = Some(Pending {
                    ticket: ticket.clone(),
                    receiver: receiver.clone(),
                    owner: owner.clone(),
                    cancelled: cancelled.clone(),
                    at: Instant::now(),
                    pairing: None,
                    credentials: None,
                });
                Ok::<_, String>(receiver)
            })();
            if admission.is_err()
                && let Some(bytes) = stored.as_mut()
            {
                bytes.fill(0);
            }
            let receiver = admission?;
            let bind = crate::presentation::interface(Some(crate::presentation::endpoint(
                &receiver.endpoint,
            )?))?;
            let (credentials, pairing, repair) = if let Some(mut bytes) = stored {
                let result = Credentials::from_bytes(&bytes);
                bytes.fill(0);
                let credentials = result?;
                match credentials.verify(bind, &receiver.endpoint, cancelled) {
                    Ok(()) => (Some(credentials), None, None),
                    Err(error) => (None, None, Some(error)),
                }
            } else {
                (
                    None,
                    Some(Pairing::begin(bind, &receiver.endpoint, cancelled)?),
                    None,
                )
            };
            owner.check()?;
            let mut selection = routing
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?;
            let pending = current(&mut selection, &ticket, &owner)?;
            pending.credentials = credentials;
            pending.pairing = pairing;
            Ok(json!({"ticket":ticket,"paired":pending.credentials.is_some(),"repair":repair}))
        }
        Action::Pair { ticket, mut pin } => {
            if !(4..=8).contains(&pin.len()) || !pin.bytes().all(|b| b.is_ascii_digit()) {
                return Err("Code AirPlay invalide.".into());
            }
            let (pairing, receiver) = {
                let mut selection = routing
                    .selection
                    .lock()
                    .map_err(|_| "Sélection AirPlay indisponible.")?;
                let pending = current(&mut selection, &ticket, &owner)?;
                (
                    pending
                        .pairing
                        .take()
                        .ok_or("Association AirPlay déjà terminée ou interrompue.")?,
                    pending.receiver.clone(),
                )
            };
            let result = pairing.finish(&pin);
            pin.replace_range(.., &"0".repeat(pin.len()));
            pin.clear();
            let credentials = result?;
            owner.check()?;
            routing
                .store
                .lock()
                .map_err(|_| "Coffre AirPlay indisponible.")?
                .prepare_write()?;
            let mut bytes = credentials.to_bytes()?;
            let result = routing
                .store
                .lock()
                .map_err(|_| "Coffre AirPlay indisponible.")?
                .set_admitted(
                    owner.source,
                    &owner.client,
                    &receiver.identity,
                    &bytes,
                    |publish| {
                        let mut selection = routing
                            .selection
                            .lock()
                            .map_err(|_| "Sélection AirPlay indisponible.")?;
                        current(&mut selection, &ticket, &owner)?;
                        owner.admit(publish)
                    },
                );
            bytes.fill(0);
            result?;
            let mut selection = routing
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?;
            current(&mut selection, &ticket, &owner)?.credentials = Some(credentials);
            Ok(json!({"ticket":ticket,"paired":true}))
        }
        Action::Forget { ticket } => {
            let identity = {
                let mut selection = routing
                    .selection
                    .lock()
                    .map_err(|_| "Sélection AirPlay indisponible.")?;
                current(&mut selection, &ticket, &owner)?
                    .receiver
                    .identity
                    .clone()
            };
            routing
                .store
                .lock()
                .map_err(|_| "Coffre AirPlay indisponible.")?
                .prepare_write()?;
            routing
                .store
                .lock()
                .map_err(|_| "Coffre AirPlay indisponible.")?
                .forget_admitted(owner.source, &owner.client, &identity, |publish| {
                    let mut selection = routing
                        .selection
                        .lock()
                        .map_err(|_| "Sélection AirPlay indisponible.")?;
                    current(&mut selection, &ticket, &owner)?;
                    owner.admit(publish)
                })?;
            let mut selection = routing
                .selection
                .lock()
                .map_err(|_| "Sélection AirPlay indisponible.")?;
            current(&mut selection, &ticket, &owner)?;
            selection.pending = None;
            Ok(json!({}))
        }
        Action::Cancel { .. } => Ok(json!({})),
    })
    .await
}

#[cfg(test)]
#[path = "airplay_routes_tests.rs"]
mod tests;
