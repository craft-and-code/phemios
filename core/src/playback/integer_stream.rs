//! Thin authenticated visit: the SDK owns integer parsing, proof, queue and device.
//! One socket/epoch/output stay together so close precedes seek or a final ACK.
//! The cohesive socket state machine deliberately exceeds the usual module size:
//! splitting reset/EOF/recorded ownership would obscure the final-ACK boundary.
use super::{Command, Policy, State, output::Signals, protocol, socket, update};
use crate::network::Client;
use aede_audio::{
    integer_output::NetworkOutput,
    integer_transport::{Context, start_request},
};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc, Mutex,
        atomic::Ordering,
        mpsc::{Receiver, TryRecvError},
    },
    time::{Duration, Instant},
};
use tungstenite::Message;
pub(super) const PREFIX: &str = "@integer/";
pub(super) fn device(value: &str) -> Result<&str, String> {
    value
        .strip_prefix(PREFIX)
        .filter(|s| {
            s.starts_with("coreaudio:")
                && s.len() > 10
                && s.len() <= 4096
                && s.trim() == *s
                && !s.chars().any(char::is_control)
        })
        .ok_or_else(|| "Choisissez explicitement une sortie PCM entière CoreAudio.".into())
}
fn send(socket: &mut socket::Socket, value: Value) -> Result<(), String> {
    socket
        .send(Message::Text(value.to_string().into()))
        .map_err(|_| "Commande PCM entier interrompue.".into())
}
fn close(
    output: &mut Option<NetworkOutput>,
    state: &Mutex<State>,
    reference: &str,
    queue: u64,
    index: usize,
) -> Result<u64, String> {
    if let Some(output) = output {
        output.close()?;
        let frames = output.consumed_frames();
        let ctx = output.context();
        let position = ctx
            .first_source_frame()
            .checked_add(frames)
            .ok_or("Position entière trop grande.")?;
        update(state, |s| {
            if s.queue_id == queue && s.index == index && s.reference == reference {
                s.retirement_confirmed = true;
                s.position =
                    (u128::from(position) * 1000 / u128::from(ctx.format().sample_rate())) as u64;
            }
        })?;
        Ok(output.acknowledgeable_frames())
    } else {
        Ok(0)
    }
}
// Keep SDK refusal presentation separate from transport and retirement evidence.
fn failure(error: &str) -> String {
    let mut messages = Vec::new();
    let mut native_refusal = false;
    for message in error.split(';').map(str::trim).filter(|s| !s.is_empty()) {
        let (message, refused) = match message {
            "integer PCM requires a dedicated active output-only DAC stream" => (
                "La sortie PCM entière exige actuellement un DAC USB avec une seule sortie dédiée, sans entrée audio. Utilisez DSP ou Sans DSP avec cette interface.",
                true,
            ),
            "integer PCM requires one explicitly ordered output stream" => (
                "La sortie PCM entière exige un seul flux de sortie dont l’ordre des canaux est vérifié. Utilisez DSP ou Sans DSP.",
                true,
            ),
            "the initial CoreAudio integer PCM profile requires a physical USB DAC" => (
                "La sortie PCM entière exclusive exige actuellement un DAC USB physique. Utilisez DSP ou Sans DSP.",
                true,
            ),
            "no exclusive integer HAL format preserves source rate, precision and channels" => (
                "Aucun format entier exclusif ne conserve la fréquence, la précision et les canaux du fichier sur ce périphérique. Utilisez DSP ou Sans DSP.",
                true,
            ),
            "CoreAudio start native IOProc failed (OSStatus 35)" => (
                "Le pilote audio n’a pas pu démarrer la sortie entière (CoreAudio 35). Une autre application audio ou un changement de configuration peut être en cause.",
                true,
            ),
            "PCM queue is closed" => ("La file PCM entière est fermée.", false),
            _ => (message, false),
        };
        native_refusal |= refused;
        if !messages.contains(&message) {
            messages.push(message);
        }
    }
    if native_refusal {
        messages.retain(|message| *message != "La file PCM entière est fermée.");
    }
    messages.join("; ")
}
fn completed_command(
    pending: &mut Option<Command>,
    commands: &Receiver<Command>,
) -> Option<Command> {
    pending.take().or_else(|| match commands.try_recv() {
        Ok(command) => Some(command),
        Err(TryRecvError::Disconnected) => Some(Command::Stop),
        Err(TryRecvError::Empty) => None,
    })
}
pub(super) fn stream(
    client: &Client,
    reference: &str,
    initial: u64,
    device_id: &str,
    commands: &Receiver<Command>,
    state: &Mutex<State>,
    signals: &Arc<Signals>,
) -> Result<Option<Command>, String> {
    let device = device(device_id)?;
    let (queue, index, render) = {
        let s = state.lock().map_err(|_| "État audio indisponible.")?;
        (s.queue_id, s.index, s.dsp.render)
    };
    let current = || {
        let s = state.lock().map_err(|_| "État audio indisponible.")?;
        if s.queue_id == queue
            && s.index == index
            && s.reference == reference
            && s.queue.get(index).is_some()
            && s.policy == Policy::Integer
        {
            Ok(())
        } else {
            Err("Lecture entière remplacée.".into())
        }
    };
    current()?;
    update(state, |s| s.retirement_confirmed = true)?;
    let settings = render.into();
    let mut socket = socket::connect(client)?;
    socket
        .send(Message::Text(
            start_request(reference, true, render.transport_window_ms())?.into(),
        ))
        .map_err(|_| "Lancement PCM entier interrompu.".to_string())?;
    let mut output: Option<NetworkOutput> = None;
    let mut epoch = 0u64;
    let mut original = None;
    let mut seeking = None;
    let mut target = (initial > 0).then_some(initial);
    let mut expected_origin = None;
    let mut acknowledged = 0;
    let mut eof = None;
    let mut recorded = false;
    let mut terminal_command = None;
    let mut progress = Instant::now();
    let mut last_consumed = 0;
    let mut ack_time = Instant::now();
    signals.paused.store(false, Ordering::Release);
    let result = (|| {
        loop {
            current()?;
            if recorded && output.as_ref().is_some_and(|n| n.snapshot().completed) {
                update(state, |s| s.confirmed = true)?;
                return Ok(completed_command(&mut terminal_command, commands));
            }
            let command = if terminal_command.is_none() {
                commands.try_recv()
            } else {
                Err(TryRecvError::Empty)
            };
            match command {
                Ok(command)
                    if !matches!(
                        command,
                        Command::Pause
                            | Command::Resume
                            | Command::Crossfade(0)
                            | Command::Policy(Policy::Integer)
                    ) && output.as_ref().is_some_and(|n| n.snapshot().completed)
                        && eof == Some(acknowledged)
                        && !recorded =>
                {
                    terminal_command = Some(command);
                }

                Ok(Command::Pause) => {
                    signals.paused.store(true, Ordering::Release);
                    update(state, |s| s.status = "paused")?;
                }
                Ok(Command::Resume) => {
                    signals.paused.store(false, Ordering::Release);
                    update(state, |s| s.status = "playing")?;
                }
                Ok(Command::Seek(ms, ticket)) if seeking.is_some() || output.is_none() => {
                    target = Some(ms);
                    update(state, |s| {
                        s.status = "connecting";
                        s.seek_id = ticket;
                    })?;
                }
                Ok(Command::Seek(ms, ticket)) => {
                    let frames = close(&mut output, state, reference, queue, index)?;
                    output = None;
                    send(
                        &mut socket,
                        json!({"type":"seek","epoch":epoch,"frames":frames,"position_ms":ms}),
                    )?;
                    seeking = Some(ms);
                    target = None;
                    acknowledged = 0;
                    eof = None;
                    recorded = false;
                    last_consumed = 0;
                    progress = Instant::now();
                    update(state, |s| {
                        s.status = "connecting";
                        s.seek_id = ticket;
                    })?;
                }

                Ok(Command::Crossfade(0)) | Ok(Command::Policy(Policy::Integer)) => {}
                Ok(command) => {
                    let consumed = close(&mut output, state, reference, queue, index)?;
                    if consumed > acknowledged {
                        send(
                            &mut socket,
                            json!({"type":"ack","epoch":epoch,"frames":consumed}),
                        )?;
                    }
                    return Ok(Some(command));
                }
                Err(TryRecvError::Disconnected) => {
                    close(&mut output, state, reference, queue, index)?;
                    return Ok(Some(Command::Stop));
                }
                Err(TryRecvError::Empty) => {}
            }
            if let Some(native) = output.as_mut() {
                native.pause(signals.paused.load(Ordering::Acquire));
                let snapshot = native.poll_admitted(current)?;
                let consumed = snapshot.consumed_frames;
                if consumed != last_consumed {
                    last_consumed = consumed;
                    progress = Instant::now();
                }
                let format = native.context().format();
                let position = native
                    .context()
                    .first_source_frame()
                    .checked_add(consumed)
                    .ok_or("Position entière trop grande.")?;
                update(state, |s| {
                    s.position =
                        (u128::from(position) * 1000 / u128::from(format.sample_rate())) as u64;
                    if snapshot.admitted {
                        s.status = if signals.paused.load(Ordering::Acquire) {
                            "paused"
                        } else {
                            "playing"
                        };
                    }
                    s.playback_evidence = Some(
                        json!({"version":1,"source":null,"transport":null,"output":null,"integer_pcm":{"received_verified":native.received_verified(),"submitted_frames":snapshot.supplied_frames,"consumed_frames":consumed,"native_completed":snapshot.completed,"hardware_qualified":false,"valid_bits":format.bits_per_sample()}}),
                    );
                })?;
                // Retain the last source frame until proof, native drain AND restoration.
                let accepted = native.acknowledgeable_frames();
                if accepted > acknowledged
                    && (ack_time.elapsed() >= Duration::from_millis(100) || snapshot.completed)
                {
                    send(
                        &mut socket,
                        json!({"type":"ack","epoch":epoch,"frames":accepted}),
                    )?;
                    acknowledged = accepted;
                    ack_time = Instant::now();
                }
                if snapshot.completed && recorded {
                    update(state, |s| s.confirmed = true)?;
                    return Ok(completed_command(&mut terminal_command, commands));
                }
                if native.pending() {
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
            }
            if progress.elapsed() > Duration::from_secs(12)
                && (!signals.paused.load(Ordering::Acquire)
                    || output.as_ref().is_some_and(|n| n.snapshot().completed))
            {
                return Err("Le flux PCM entier ne progresse plus.".into());
            }
            match socket.read() {
                Ok(Message::Text(text)) => {
                    if text.len() > 8192 {
                        return Err("Message PCM entier trop volumineux.".into());
                    }
                    let value: Value =
                        serde_json::from_str(&text).map_err(|_| "Message PCM entier invalide.")?;
                    match value["type"].as_str() {
                        Some("format") => {
                            if seeking.is_some() || output.is_some() {
                                return Err("Format entier inattendu.".into());
                            }
                            let ctx = Context::from_format(&value, reference, epoch)?;
                            let fmt = ctx.format();
                            if original.is_some_and(|old| old != fmt) {
                                return Err("Le format de la source entière a changé.".into());
                            }
                            original.get_or_insert(fmt);
                            if expected_origin.take().is_some_and(|ms| {
                                u128::from(ctx.first_source_frame())
                                    != u128::from(ms) * u128::from(fmt.sample_rate()) / 1000
                            }) {
                                return Err("Position entière réinitialisée incohérente.".into());
                            }
                            if let Some(ms) = target.take() {
                                send(
                                    &mut socket,
                                    json!({"type":"seek","epoch":epoch,"frames":0,"position_ms":ms}),
                                )?;
                                seeking = Some(ms);
                            } else {
                                let native = NetworkOutput::open(ctx, device, settings)?;
                                update(state, |s| s.retirement_confirmed = false)?;
                                output = Some(native);
                                update(state, |s| {
                                    s.chain = None;
                                    s.chain_open = true;
                                    s.original_chain = Some(
                                        json!({"version":1,"id":format!("integer/{}/{}/{epoch}",s.queue_id,s.index),"route":"integer","destination":"device","policy":"bit-perfect","precision":null,"effects":[],"input":{"rate":fmt.sample_rate(),"channels":fmt.channels(),"bits":fmt.bits_per_sample()},"output":{"rate":fmt.sample_rate(),"channels":fmt.channels(),"bits":fmt.bits_per_sample()},"health":null,"consumedFrames":null,"diagnostics":null}),
                                    );
                                    s.rate = fmt.sample_rate();
                                    s.duration = value["duration_ms"].as_u64();
                                    s.confirmed = false;
                                    s.playback_evidence = None;
                                    s.status = "connecting";
                                })?;
                            }
                            progress = Instant::now();
                        }
                        Some("reset") => {
                            let ms = seeking
                                .take()
                                .ok_or("Réinitialisation entière inattendue.")?;
                            let next = protocol::unsigned(&value, "epoch")?;
                            if next <= epoch {
                                return Err("Époque entière incohérente.".into());
                            }
                            epoch = next;
                            expected_origin = Some(ms);
                            send(&mut socket, json!({"type":"reset_ack","epoch":epoch}))?;
                            acknowledged = 0;
                            eof = None;
                            recorded = false;
                            last_consumed = 0;
                            progress = Instant::now();
                        }
                        Some("eof") if seeking.is_some() => {}
                        Some("eof") => {
                            let n = output.as_mut().ok_or("Fin entière avant son format.")?;
                            if eof.is_some() {
                                return Err("Fin entière répétée.".into());
                            }
                            n.finish(&value)?;
                            eof = Some(protocol::unsigned(&value, "frames")?);
                            progress = Instant::now();
                        }
                        Some("recorded") => {
                            let native = output
                                .as_ref()
                                .ok_or("Confirmation entière avant son format.")?;
                            native.context().validate_recorded(&value)?;
                            if eof.is_none()
                                || acknowledged != eof.unwrap_or(0)
                                || !output.as_ref().is_some_and(|n| {
                                    n.snapshot().completed
                                        || (eof == Some(0) && n.received_verified())
                                })
                            {
                                return Err("Confirmation entière prématurée.".into());
                            }
                            recorded = true;
                        }
                        Some("error") => return Err(protocol::failure(&value)),
                        // Interactive catalogue notifications do not carry PCM or
                        // establish completion; SDK payload/EOF and consumed ACKs do.
                        Some("queue" | "track" | "track_end" | "ready" | "ended") => {}
                        _ => return Err("Réponse PCM entière inattendue.".into()),
                    }
                }
                Ok(Message::Binary(bytes)) if seeking.is_some() => {
                    let _ = bytes;
                }
                Ok(Message::Binary(bytes)) => {
                    output
                        .as_mut()
                        .ok_or("Données entières avant leur format.")?
                        .receive(&bytes)?;
                    progress = Instant::now();
                }
                Ok(Message::Ping(bytes)) => {
                    socket
                        .send(Message::Pong(bytes))
                        .map_err(|_| "Transport entier interrompu.")?;
                }
                Ok(Message::Pong(_)) => {}
                Ok(Message::Close(_)) => {
                    if recorded && output.as_ref().is_some_and(|n| n.snapshot().completed) {
                        update(state, |s| s.confirmed = true)?;
                        return Ok(completed_command(&mut terminal_command, commands));
                    }
                    return Err("Flux entier fermé avant sa validation finale.".into());
                }
                Ok(_) => return Err("Trame entière inattendue.".into()),
                Err(tungstenite::Error::Io(e))
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) => {}
                Err(_) => return Err("Transport entier interrompu.".into()),
            }
        }
    })();
    let cleanup = close(&mut output, state, reference, queue, index);
    update(state, |s| {
        s.retirement_confirmed &= cleanup.is_ok();
    })?;
    match (result, cleanup) {
        (Ok(v), Ok(_)) => Ok(v),
        (Err(e), Ok(_)) => Err(e),
        (Ok(_), Err(e)) => Err(e),
        (Err(e), Err(c)) => Err(format!("{e}; {c}")),
    }
    .map_err(|error| failure(&error))
}
#[cfg(test)]
#[path = "integer_stream_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "integer_retirement_tests.rs"]
mod retirement_tests;
