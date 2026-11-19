//! Two independently authenticated visits; ACKs count each voice actually rendered.
use super::crossfade_feedback::Feedback;
use super::{Policy, protocol, socket};
use crate::network::Client;
use serde_json::{Value, json};
use std::cell::Cell;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicU64, Ordering},
    mpsc::{self, Receiver, SyncSender},
};
use std::time::{Duration, Instant};
use tungstenite::Message;

#[derive(Clone)]
struct NativeRequest {
    measure_album_normalization: bool,
    dsp: super::dsp_settings::DspSettings,
    assume_alac_layout: bool,
    dsd_pcm_rate: u32,
}

pub(super) enum Packet {
    Format(protocol::Format),
    Samples(Vec<[f32; 8]>),
    End,
}
pub(super) struct Envelope {
    pub generation: u64,
    pub packet: Result<Packet, String>,
}
pub(super) struct SeekRequest {
    pub position: u64,
    pub frames: u64,
    pub generation: u64,
}
pub(super) struct Clock {
    pub preparing: Mutex<Option<Instant>>,
    pub programme_frames: AtomicU64,
    pub evidence: Mutex<super::crossfade_integrity::Evidence>,
    pub consumed: AtomicU64,
    pub generation: AtomicU64,
    pub seek: Mutex<Option<SeekRequest>>,
    pub stop: AtomicBool,
    pub confirmed: AtomicBool,
    pub recorded: AtomicBool,
}
pub(super) struct Source {
    prepared_at: Cell<Option<Instant>>,
    packets: Receiver<Envelope>,
    generation: u64,
    pub clock: Arc<Clock>,
    handle: Option<std::thread::JoinHandle<Result<(), String>>>,
    failure: Option<String>,
}
impl Source {
    #[cfg(test)]
    pub fn open(
        client: &Client,
        reference: String,
        rate: u32,
        initial: u64,
        policy: Policy,
    ) -> Self {
        Self::open_mode(client, reference, rate, initial, policy, None)
    }
    #[cfg(test)]
    pub fn open_native(
        client: &Client,
        reference: String,
        initial: u64,
        policy: Policy,
        settings: super::dsp_settings::DspSettings,
        assume_alac_layout: bool,
    ) -> Self {
        Self::open_native_with_rate(
            client,
            reference,
            initial,
            policy,
            settings,
            (
                assume_alac_layout,
                88200,
                client.native_album_normalization_supported(),
            ),
        )
    }
    pub fn open_native_with_rate(
        client: &Client,
        reference: String,
        initial: u64,
        policy: Policy,
        settings: super::dsp_settings::DspSettings,
        preparation: (bool, u32, bool),
    ) -> Self {
        Self::open_mode(
            client,
            reference,
            48000,
            initial,
            policy,
            Some(NativeRequest {
                measure_album_normalization: preparation.2,
                dsp: settings,
                assume_alac_layout: preparation.0,
                dsd_pcm_rate: preparation.1,
            }),
        )
    }
    fn open_mode(
        client: &Client,
        reference: String,
        rate: u32,
        initial: u64,
        policy: Policy,
        native: Option<NativeRequest>,
    ) -> Self {
        let client = client.clone();
        let (tx, packets) = mpsc::sync_channel(4);
        let clock = Arc::new(Clock {
            preparing: Default::default(),
            programme_frames: AtomicU64::new(u64::MAX),
            evidence: Default::default(),
            consumed: AtomicU64::new(0),
            generation: AtomicU64::new(0),
            seek: Mutex::new(None),
            stop: AtomicBool::new(false),
            confirmed: AtomicBool::new(false),
            recorded: AtomicBool::new(false),
        });
        let held = clock.clone();
        let handle = std::thread::spawn(move || {
            let result = pump(
                &client,
                &reference,
                (rate, policy),
                initial,
                &tx,
                &held,
                native,
            );
            if let Err(error) = &result {
                let _ = tx.try_send(Envelope {
                    generation: held.generation.load(Ordering::Acquire),
                    packet: Err(error.clone()),
                });
            }
            result
        });
        Self {
            prepared_at: Cell::new(None),
            packets,
            generation: 0,
            clock,
            handle: Some(handle),
            failure: None,
        }
    }
    /// Retain this visit and discard old prefetched packets without closing its socket.
    pub fn seek(&mut self, position: u64, frames: u64) -> Result<(), String> {
        if position > 86_400_000 || self.clock.stop.load(Ordering::Relaxed) {
            return Err("Déplacement du fondu invalide.".into());
        }
        let mut request = self
            .clock
            .seek
            .lock()
            .map_err(|_| "Commande de fondu indisponible.")?;
        if request.is_some() {
            return Err("Déplacement du fondu déjà en cours.".into());
        }
        self.generation = self
            .generation
            .checked_add(1)
            .ok_or("Génération du fondu épuisée.")?;
        *self
            .clock
            .evidence
            .lock()
            .map_err(|_| "Playback evidence unavailable.")? = Default::default();
        self.clock.consumed.store(0, Ordering::Relaxed);
        self.clock
            .generation
            .store(self.generation, Ordering::Release);
        *request = Some(SeekRequest {
            position,
            frames,
            generation: self.generation,
        });
        Ok(())
    }
    pub fn try_recv(&self) -> Result<Result<Packet, String>, mpsc::TryRecvError> {
        loop {
            let value = self.packets.try_recv()?;
            if value.generation == self.generation {
                if matches!(&value.packet, Ok(Packet::Format(_))) {
                    // Keep startup alive until the mixer has received Format;
                    // parsing it on the worker must not race the mixer's tick.
                    let Ok(mut preparing) = self.clock.preparing.lock() else {
                        return Ok(Err("Préparation audio indisponible.".into()));
                    };
                    self.prepared_at.set(
                        preparing
                            .take()
                            .filter(|at| {
                                at.elapsed() <= Duration::from_secs(12)
                                    && !self.clock.stop.load(Ordering::Acquire)
                            })
                            .map(|_| Instant::now()),
                    );
                }
                return Ok(value.packet);
            }
        }
    }
    pub fn take_prepared_at(&self) -> Option<Instant> {
        self.prepared_at.take()
    }
    /// Only negotiated, pre-format work can postpone an otherwise idle source startup.
    pub fn preparing_recent(&self) -> Result<bool, String> {
        Ok(!self.clock.stop.load(Ordering::Acquire)
            && self
                .clock
                .preparing
                .lock()
                .map_err(|_| "Préparation audio indisponible.")?
                .is_some_and(|at| at.elapsed() <= Duration::from_secs(12)))
    }
    /// Ask the existing worker to confirm its visit without waiting on the producer.
    /// A mixer keeps at most one retiring source; a pending result retains its handle.
    pub fn retire(&mut self) -> Result<bool, String> {
        self.clock.stop.store(true, Ordering::Release);
        if self
            .handle
            .as_ref()
            .is_some_and(|handle| !handle.is_finished())
        {
            return Ok(false);
        }
        self.finish()?;
        Ok(true)
    }
    pub fn finish(&mut self) -> Result<(), String> {
        self.clock.stop.store(true, Ordering::Release);
        if let Some(failure) = &self.failure {
            return Err(failure.clone());
        }
        if let Some(handle) = self.handle.take() {
            let result = handle
                .join()
                .map_err(|_| "Arrêt du flux de fondu interrompu.".to_owned())
                .and_then(|result| result);
            if let Err(error) = &result {
                self.failure = Some(error.clone());
            }
            result?;
        }
        Ok(())
    }
}
impl Drop for Source {
    fn drop(&mut self) {
        let _ = self.finish();
    }
}
fn send(socket: &mut socket::Socket, value: Value) -> Result<(), String> {
    socket
        .send(Message::Text(value.to_string().into()))
        .map_err(|_| "Flux de fondu interrompu.".into())
}
fn pump(
    client: &Client,
    reference: &str,
    output: (u32, Policy),
    initial: u64,
    tx: &SyncSender<Envelope>,
    clock: &Clock,
    native: Option<NativeRequest>,
) -> Result<(), String> {
    let (rate, policy) = output;
    if policy == Policy::Dsp
        && native.as_ref().is_some_and(|n| {
            n.measure_album_normalization
                && n.dsp.normalize == aede_audio::playback::Normalization::Album
        })
        && !client.native_album_normalization_supported()
    {
        return Err("Ce serveur Aède ne permet pas le calcul du niveau album avant lecture. Mettez-le à jour ou désactivez cette option.".into());
    }
    let mut socket = socket::connect_admitted(client, || {
        if clock.stop.load(Ordering::Acquire) {
            Err("Préparation audio annulée.".into())
        } else {
            Ok(())
        }
    })?;
    let mut request: Value = serde_json::from_str(&protocol::album_profiles_request(
        if let Some(settings) = &native {
            protocol::start_native_speakers(
                reference,
                policy,
                settings.dsp.clone(),
                settings.assume_alac_layout,
                settings.dsd_pcm_rate,
            )?
        } else {
            protocol::start(reference, rate, policy)?
        },
        client.album_dsp_supported(),
        policy,
    )?)
    .map_err(|_| "Démarrage de fondu invalide.")?;
    let prepare_album = native.is_some()
        && policy == Policy::Dsp
        && client.native_album_normalization_supported()
        && request["normalize"] == "album"
        && (native
            .as_ref()
            .is_some_and(|n| n.measure_album_normalization)
            || client.native_album_normalization_reuse_supported());
    if prepare_album {
        request["client_dsp"] = json!(true);
        request["prepare_album_normalization"] = json!(true);
        if client.native_album_normalization_reuse_supported() {
            request["measure_album_normalization"] = json!(
                native
                    .as_ref()
                    .is_some_and(|n| n.measure_album_normalization)
            );
        }
    }
    send(&mut socket, request)?;
    let mut feedback = Feedback {
        epoch: 0,
        generation: 0,
        seeking: false,
        acknowledged: 0,
        last: Instant::now(),
        eof: None,
        stopped: false,
        deadline: None,
    };
    let mut verifier: Option<super::crossfade_integrity::Verifier> = None;
    let mut channels = None;
    let mut format_seen = false;
    let requested_headroom = prepare_album
        || policy == Policy::Dsp && native.as_ref().is_some_and(|s| s.dsp.requires_post());
    let mut unclipped = false;
    let mut seeking = initial > 0;
    let mut seek_sent = false;
    let mut sent = 0_u64;
    loop {
        feedback.tick(&mut socket, clock)?;
        if feedback.seeking && channels.is_some() {
            seeking = true;
            seek_sent = true;
        }
        match socket.read() {
            Ok(Message::Text(text)) => {
                if text.len() > protocol::FORMAT_MESSAGE_BYTES {
                    return Err("Message de fondu trop volumineux.".into());
                }
                let value: Value =
                    serde_json::from_str(&text).map_err(|_| "Message de fondu invalide.")?;
                match value["type"].as_str() {
                    // Audio already in flight is discarded after Stop; its
                    // format/EOF cannot revive the visit or fail its confirmation.
                    Some("format" | "eof" | "preparing") if feedback.stopped => continue,
                    Some("preparing")
                        if prepare_album
                            && !format_seen
                            && value["stage"] == "album_normalization"
                            && value
                                .get("epoch")
                                .is_none_or(|epoch| epoch.as_u64() == Some(feedback.epoch)) =>
                    {
                        *clock
                            .preparing
                            .lock()
                            .map_err(|_| "Préparation audio indisponible.")? = Some(Instant::now());
                    }
                    Some("format") => {
                        format_seen = true;
                        if native.as_ref().is_some_and(|s| s.assume_alac_layout)
                            && value["assume_alac_layout"] != json!(true)
                        {
                            return Err("Le moteur Aède ne confirme pas l’option ALAC ; mettez-le à jour ou désactivez cette option.".into());
                        }
                        if let Some(settings) = &native
                            && settings.dsd_pcm_rate != 88200
                            && value["dsd_pcm_rate"] != json!(settings.dsd_pcm_rate)
                        {
                            return Err("Le moteur Aède ne confirme pas le profil PCM DSD ; mettez-le à jour ou choisissez 88,2 kHz.".into());
                        }
                        let negotiated = if native.is_some() {
                            u32::try_from(protocol::unsigned(&value, "sample_rate")?)
                                .ok()
                                .filter(|v| (8000..=384000).contains(v))
                                .ok_or("Fréquence source PCM invalide.")?
                        } else {
                            rate
                        };
                        let format = protocol::format(&value, reference, negotiated)?;
                        if format.client_dsp != requested_headroom
                            && !(!requested_headroom
                                && policy == Policy::Dsp
                                && client.album_dsp_supported()
                                && format.client_dsp
                                && format.album_dsp.is_some())
                        {
                            return Err(
                                "Le moteur Aède ne confirme pas le profil DSP flottant demandé."
                                    .into(),
                            );
                        }
                        if let Some(native) = &native
                            && policy == Policy::Dsp
                        {
                            if native.dsp.normalize != aede_audio::playback::Normalization::Off {
                                native.dsp.received_gain(
                                    format.pcm_peak,
                                    format.normalization_reference_lufs,
                                )?;
                            }
                            let required = native.dsp.render.transport_window_ms();
                            if required > 1000
                                && protocol::unsigned(&value, "max_unacknowledged_frames")?
                                    < u64::from(format.rate) * u64::from(required) / 1000
                            {
                                return Err(
                                    "The engine does not confirm the requested PCM reserve.".into(),
                                );
                            }
                        }
                        verifier = Some(super::crossfade_integrity::Verifier::new(&format, clock)?);
                        unclipped = format.client_dsp;
                        feedback.epoch = format.epoch;
                        if seeking && !seek_sent {
                            send(
                                &mut socket,
                                json!({"type":"seek","epoch":feedback.epoch,"frames":0,"position_ms":initial}),
                            )?;
                            seek_sent = true;
                            feedback.seeking = true;
                            feedback.deadline = Some(Instant::now() + Duration::from_secs(12));
                        } else if !seeking {
                            feedback.seeking = false;
                            feedback.deadline = None;
                            channels = Some(format.channels);
                            feedback.publish(&mut socket, clock, tx, Ok(Packet::Format(format)))?;
                        }
                    }
                    Some("reset") => {
                        format_seen = false;
                        feedback.epoch = protocol::unsigned(&value, "epoch")?;
                        channels = None;
                        verifier = None;
                        *clock
                            .evidence
                            .lock()
                            .map_err(|_| "Playback evidence unavailable.")? = Default::default();
                        clock.programme_frames.store(u64::MAX, Ordering::Release);
                        sent = 0;
                        feedback.acknowledged = 0;
                        feedback.eof = None;
                        seeking = false;
                        send(
                            &mut socket,
                            json!({"type":"reset_ack","epoch":feedback.epoch}),
                        )?;
                    }
                    Some("track_end") if !seeking && !feedback.seeking => {
                        if let Some(frames) = protocol::programme_end(&value, sent, reference)? {
                            clock.programme_frames.store(frames, Ordering::Release);
                        }
                    }
                    Some("recorded") if value["track"] == reference => {
                        clock.recorded.store(true, Ordering::Release);
                    }
                    Some("queue" | "track" | "track_end" | "recorded") => {}
                    Some("eof") if !seeking => {
                        if protocol::unsigned(&value, "epoch")? != feedback.epoch
                            || protocol::unsigned(&value, "frames")? != sent
                        {
                            return Err("Fin du flux de fondu incohérente.".into());
                        }
                        if let Some(verifier) = &verifier {
                            verifier.finish(&value, clock, feedback.epoch, sent)?;
                        }
                        feedback.eof = Some(sent);
                        feedback.publish(&mut socket, clock, tx, Ok(Packet::End))?;
                    }
                    Some("eof") => {}
                    Some("saved")
                        if feedback.stopped || feedback.eof == Some(feedback.acknowledged) =>
                    {
                        clock.confirmed.store(true, Ordering::Release);
                        let _ = socket.close(None);
                        return Ok(());
                    }
                    Some("saved") => return Err("Confirmation de l’écoute prématurée.".into()),
                    Some("error") => {
                        return Err(protocol::failure(&value));
                    }
                    _ => return Err("Message de fondu inconnu.".into()),
                }
            }
            Ok(Message::Binary(bytes)) if !seeking && !feedback.stopped => {
                if let Some(verifier) = &mut verifier {
                    verifier.push(clock, feedback.epoch, &bytes)?;
                }
                let frames =
                    protocol::pcm_bus(&bytes, channels.ok_or("PCM avant son format.")?, unclipped)?;
                sent += frames.len() as u64;
                feedback.publish(&mut socket, clock, tx, Ok(Packet::Samples(frames)))?;
            }
            Ok(Message::Binary(_)) => {}
            Ok(Message::Ping(bytes)) => socket
                .send(Message::Pong(bytes))
                .map_err(|_| "Flux de fondu interrompu.".to_owned())?,
            Ok(Message::Pong(_)) => {}
            Ok(Message::Close(_)) | Err(tungstenite::Error::ConnectionClosed) => {
                return Err("Le serveur n’a pas confirmé cette écoute.".into());
            }
            Err(error) if socket::transient(&error) => {}
            Err(_) => return Err("Connexion du fondu interrompue.".into()),
            _ => return Err("Trame de fondu inattendue.".into()),
        }
    }
}

#[cfg(test)]
#[path = "crossfade_source_tests.rs"]
mod tests;
