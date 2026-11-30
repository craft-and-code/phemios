//! One authenticated original-bit visit. The actor retains queue/history ownership;
//! this state machine owns one bounded packet and one exclusive output. Seek,
//! ACK and close stay together so no detached output can outlive its visit.
use super::{
    Command, Policy, State, dop_protocol as wire, output::Signals, protocol, socket, update,
};
use crate::network::Client;
use aede_audio::dop::{Payload, output::Snapshot, stream_output::StreamOutput};
use serde_json::{Value, json};
use std::sync::{
    Arc, Mutex,
    atomic::Ordering,
    mpsc::{self, Receiver},
};
use std::time::{Duration, Instant};
use tungstenite::Message;
#[derive(Clone)]
pub(super) struct Position {
    pub reference: String,
    pub occurrence: usize,
    pub rate: u32,
    pub samples: u64,
    pub position: u64,
}
trait Sink {
    fn write(&mut self, words: &[Payload]) -> Result<usize, String>;
    fn finish(&mut self) -> Result<(), String>;
    fn poll(&mut self, current: &dyn Fn() -> Result<(), String>) -> Result<Snapshot, String>;
    fn snapshot(&self) -> Snapshot;
    fn consumed(&self) -> u64;
    fn is_admitted(&self) -> bool;
    fn pause(&self);
    fn resume(&self);
    fn mute(&self, value: bool);
    fn close(&mut self) -> Result<(), String>;
}
impl Sink for StreamOutput {
    fn write(&mut self, words: &[Payload]) -> Result<usize, String> {
        StreamOutput::write(self, words)
    }
    fn finish(&mut self) -> Result<(), String> {
        StreamOutput::finish(self)
    }
    fn poll(&mut self, current: &dyn Fn() -> Result<(), String>) -> Result<Snapshot, String> {
        self.poll_admitted(current)
    }
    fn snapshot(&self) -> Snapshot {
        StreamOutput::snapshot(self)
    }
    fn consumed(&self) -> u64 {
        self.consumed_frames()
    }
    fn is_admitted(&self) -> bool {
        StreamOutput::is_admitted(self)
    }
    fn pause(&self) {
        StreamOutput::pause(self);
    }
    fn resume(&self) {
        StreamOutput::resume(self);
    }
    fn mute(&self, value: bool) {
        self.set_muted(value);
    }
    fn close(&mut self) -> Result<(), String> {
        StreamOutput::close(self)
    }
}
#[derive(Clone, Copy)]
enum Target {
    Ms(u64),
    Samples(u64),
}
fn send(socket: &mut socket::Socket, value: Value) -> Result<(), String> {
    socket
        .send(Message::Text(value.to_string().into()))
        .map_err(|_| "Commande DSD interrompue.".into())
}
fn seek(
    socket: &mut socket::Socket,
    epoch: u64,
    frames: u64,
    target: Target,
) -> Result<(), String> {
    let mut value = json!({"type":"seek", "epoch":epoch, "frames":frames});
    match target {
        Target::Ms(ms) => value["position_ms"] = ms.into(),
        Target::Samples(bits) => value["position_samples"] = bits.into(),
    }
    send(socket, value)
}
fn publish(
    state: &Mutex<State>,
    snapshot: Snapshot,
    reference: &str,
    occurrence: usize,
) -> Result<(), String> {
    let position = u128::from(snapshot.position_samples)
        .checked_mul(1000)
        .and_then(|bits| bits.checked_div(u128::from(snapshot.source_rate)))
        .and_then(|ms| u64::try_from(ms).ok())
        .ok_or("Position DSD invalide.")?;
    update(state, |s| {
        s.position = position;
        s.dsd = Some(Position {
            reference: reference.into(),
            occurrence,
            rate: snapshot.source_rate,
            samples: snapshot.source_samples,
            position: snapshot.position_samples,
        });
    })
}
fn close(
    output: &mut Option<Box<dyn Sink>>,
    state: &Mutex<State>,
    reference: &str,
    occurrence: usize,
) -> Result<u64, String> {
    let Some(output) = output else { return Ok(0) };
    output.pause();
    let result = output.close();
    // Capture after retirement: a native write already in flight belongs in
    // this visit's final ACK, never the resumed connection.
    publish(state, output.snapshot(), reference, occurrence)?;
    let consumed = output.consumed();
    result.map(|()| consumed)
}
pub(super) fn stream(
    client: &Client,
    reference: &str,
    initial: u64,
    device: &str,
    commands: &Receiver<Command>,
    state: &Mutex<State>,
    signals: &Arc<Signals>,
) -> Result<Option<Command>, String> {
    run_with(
        client,
        reference,
        initial,
        device,
        commands,
        state,
        signals,
        |header, device| {
            StreamOutput::open(
                header.wire,
                header.source_samples,
                header.position_samples,
                device,
            )
            .map(|sink| Box::new(sink) as Box<dyn Sink>)
        },
    )
}
fn run_with(
    client: &Client,
    reference: &str,
    initial: u64,
    device: &str,
    commands: &Receiver<Command>,
    state: &Mutex<State>,
    signals: &Arc<Signals>,
    mut factory: impl FnMut(wire::Header, &str) -> Result<Box<dyn Sink>, String>,
) -> Result<Option<Command>, String> {
    let device = wire::device(device)?;
    let (queue, occurrence, target, retained) = {
        let s = state.lock().map_err(|_| "État audio indisponible.")?;
        let exact = s
            .dsd
            .as_ref()
            .filter(|p| p.reference == reference && p.occurrence == s.index);
        (
            s.queue_id,
            s.index,
            exact
                .map(|p| Target::Samples(p.position))
                .filter(|t| !matches!(t, Target::Samples(0)))
                .or((initial > 0).then_some(Target::Ms(initial))),
            exact.cloned(),
        )
    };
    let current = || {
        let s = state.lock().map_err(|_| "État audio indisponible.")?;
        if s.queue_id == queue
            && s.index == occurrence
            && s.reference == reference
            && s.queue.contains(&occurrence)
            && s.policy == Policy::Dop
        {
            Ok(())
        } else {
            Err("Lecture DSD annulée ou remplacée.".into())
        }
    };
    current()?;
    update(state, |s| s.retirement_confirmed = true)?;
    signals.paused.store(false, Ordering::Release);
    let mut socket = socket::connect(client)?;
    socket
        .send(Message::Text(wire::start(reference)?.into()))
        .map_err(|_| "Lancement DSD interrompu.".to_owned())?;
    let mut output: Option<Box<dyn Sink>> = None;
    let mut header: Option<wire::Header> = None;
    let mut original: Option<wire::Header> = None;
    let mut epoch = 0;
    let mut target = target;
    let mut seeking = target.is_some();
    let mut seek_sent = false;
    let mut seek_ticket = None;
    let mut deferred = None;
    let mut terminal_command = None;
    let mut reset_position = None;
    let mut pending: Vec<Payload> = Vec::new();
    let mut pending_at = 0;
    let mut sent = 0u64;
    let mut acknowledged = 0;
    let mut observed = 0;
    let mut eof = None;
    let mut final_ack = false;
    let mut closed = false;
    let mut progress = Instant::now();
    let mut ack_time = Instant::now();
    let result = (|| {
        loop {
            current()?;
            let command = if terminal_command.is_some() {
                Err(mpsc::TryRecvError::Empty)
            } else if !seeking && header.is_some() && deferred.is_some() {
                deferred.take().ok_or(mpsc::TryRecvError::Empty)
            } else {
                commands.try_recv()
            };
            match command {
                Ok(Command::Crossfade(0)) | Ok(Command::Policy(Policy::Dop)) => {}
                // The successful final ACK seals this epoch. Keep the next
                // actor action while history closes; never send a new seek or
                // Stop to a visit the server has already completed.
                Ok(command) if final_ack => terminal_command = Some(command),
                Err(mpsc::TryRecvError::Disconnected) if final_ack => {
                    terminal_command = Some(Command::Stop);
                }
                Ok(Command::Seek(ms, ticket)) if !seeking && header.is_some() => {
                    let frames = close(&mut output, state, reference, occurrence)?;
                    output = None;
                    seek(&mut socket, epoch, frames, Target::Ms(ms))?;
                    target = Some(Target::Ms(ms));
                    seeking = true;
                    seek_sent = true;
                    seek_ticket = Some(ticket);
                    pending.clear();
                    pending_at = 0;
                    progress = Instant::now();
                    update(state, |s| {
                        s.status = "connecting";
                        s.confirmed = false;
                    })?;
                }
                Ok(command @ Command::Seek(..)) => deferred = Some(command),
                Ok(command) => return Ok(Some(command)),
                Err(mpsc::TryRecvError::Disconnected) => return Ok(Some(Command::Stop)),
                Err(mpsc::TryRecvError::Empty) => {}
            }
            if let Some(sink) = output.as_mut() {
                sink.mute(signals.dop_muted.load(Ordering::Acquire));
                if pending_at < pending.len() {
                    pending_at += sink.write(&pending[pending_at..])?;
                    if pending_at == pending.len() {
                        pending.clear();
                        pending_at = 0;
                    }
                }
                let snapshot = sink.poll(&current)?;
                // Preparation can finish between command polls. Keep its
                // initial pause until admission, and process any intervening
                // command before releasing words or sending the final ACK.
                if terminal_command.is_none() && deferred.is_none() {
                    match commands.try_recv() {
                        Ok(command) => deferred = Some(command),
                        Err(mpsc::TryRecvError::Disconnected) => deferred = Some(Command::Stop),
                        Err(mpsc::TryRecvError::Empty) => {}
                    }
                    if deferred.is_some() {
                        sink.pause();
                        continue;
                    }
                }
                if terminal_command.is_none() && sink.is_admitted() {
                    sink.mute(signals.dop_muted.load(Ordering::Acquire));
                    sink.resume();
                }
                let consumed = sink.consumed();
                publish(state, snapshot.clone(), reference, occurrence)?;
                if header.is_some_and(|header| snapshot.position_samples > header.position_samples)
                    || snapshot.completed
                {
                    update(state, |s| s.status = "playing")?;
                }
                if consumed > observed {
                    observed = consumed;
                    progress = Instant::now();
                }
                // The final word may be handed to a driver before drain and
                // restoration succeed. Only completed certifies final output.
                let complete = snapshot.completed && eof == Some(consumed);
                let admitted = if snapshot.completed {
                    consumed
                } else {
                    consumed.min(header.map_or(0, |h| h.frames().saturating_sub(1)))
                };
                if !seeking
                    && ((admitted > acknowledged
                        && ack_time.elapsed() >= Duration::from_millis(50))
                        || (complete && !final_ack))
                {
                    send(
                        &mut socket,
                        json!({"type":"ack","epoch":epoch,"frames":admitted}),
                    )?;
                    acknowledged = admitted;
                    ack_time = Instant::now();
                    final_ack = complete;
                }
                if closed && snapshot.completed && eof == Some(consumed) && final_ack {
                    return Ok(terminal_command.take());
                }
            }
            if progress.elapsed() > Duration::from_secs(12) {
                return Err("Le flux DSD Aède ne progresse plus.".into());
            }
            if closed || pending_at < pending.len() {
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            match socket.read() {
                Ok(Message::Text(text)) => {
                    if text.len() > 4096 {
                        return Err("Message DSD Aède trop volumineux.".into());
                    }
                    let value: Value =
                        serde_json::from_str(&text).map_err(|_| "Message DSD Aède invalide.")?;
                    match value["type"].as_str() {
                        Some("format") => {
                            let next = wire::format(&value, reference)?;
                            if original.is_none()
                                && (next.position_samples != 0
                                    || retained.as_ref().is_some_and(|held| {
                                        held.rate != next.wire.source_rate()
                                            || held.samples != next.source_samples
                                    }))
                            {
                                return Err("La source DSD a changé depuis la pause.".into());
                            }
                            if original.is_some_and(|first| !first.same_source(next))
                                || (!seeking && header.is_some())
                            {
                                return Err("La source DSD a changé pendant la lecture.".into());
                            }
                            if let Some(expected) = reset_position.take()
                                && (next.position_samples != expected || next.epoch != epoch)
                            {
                                return Err("Réinitialisation DSD incohérente.".into());
                            }
                            original.get_or_insert(next);
                            epoch = next.epoch;
                            if seeking && !seek_sent {
                                seek(
                                    &mut socket,
                                    epoch,
                                    0,
                                    target.ok_or("Position DSD absente.")?,
                                )?;
                                seek_sent = true;
                            } else if !seeking {
                                current()?;
                                update(state, |s| s.retirement_confirmed = false)?;
                                let prepared = factory(next, device)?;
                                prepared.pause();
                                output = Some(prepared);
                                header = Some(next);
                                update(state, |s| {
                                    s.status = "connecting";
                                    s.chain = None;
                                    s.chain_open = true;
                                    s.original_chain = Some(
                                        json!({"version":1,"id":format!("dop/{}/{}/{epoch}",s.queue_id,s.index),"route":"dop","destination":"device","policy":"dop","precision":null,"effects":[],"input":null,"output":{"rate":next.wire.carrier_rate(),"channels":next.wire.channels(),"bits":24},"health":null,"consumedFrames":null,"diagnostics":null}),
                                    );
                                    s.rate = next.wire.carrier_rate();
                                    s.duration = Some(next.duration_ms());
                                    s.confirmed = false;
                                    if let Some(ticket) = seek_ticket.take() {
                                        s.seek_id = ticket;
                                    }
                                })?;
                                if let Some(sink) = output.as_ref() {
                                    publish(state, sink.snapshot(), reference, occurrence)?;
                                }
                            }
                            progress = Instant::now();
                        }
                        Some("reset") => {
                            if !seeking || !seek_sent {
                                return Err("Réinitialisation DSD inattendue.".into());
                            }
                            let next = protocol::unsigned(&value, "epoch")?;
                            if next <= epoch {
                                return Err("Époque DSD incohérente.".into());
                            }
                            let position = protocol::unsigned(&value, "position_samples")?;
                            let source = original.ok_or("Position DSD reçue avant son format.")?;
                            if position > source.source_samples
                                || (position != source.source_samples
                                    && !position.is_multiple_of(16))
                                || protocol::milliseconds(
                                    &value,
                                    "position_ms",
                                    source.wire.carrier_rate(),
                                )? != position * 1000 / u64::from(source.wire.source_rate())
                                || matches!(target,Some(Target::Samples(expected)) if expected!=position)
                            {
                                return Err("Position DSD incohérente.".into());
                            }
                            epoch = next;
                            reset_position = Some(position);
                            seeking = false;
                            seek_sent = false;
                            header = None;
                            eof = None;
                            sent = 0;
                            acknowledged = 0;
                            observed = 0;
                            final_ack = false;
                            send(&mut socket, json!({"type":"reset_ack","epoch":epoch}))?;
                            progress = Instant::now();
                        }
                        Some("queue" | "track" | "track_end") => {}
                        Some("eof") => {
                            if seeking {
                                continue;
                            }
                            let source = header.ok_or("Fin DSD reçue avant son format.")?;
                            let frames = protocol::unsigned(&value, "frames")?;
                            if protocol::unsigned(&value, "epoch")? != epoch
                                || frames != sent
                                || frames != source.frames()
                                || eof.is_some()
                            {
                                return Err("Fin DSD Aède incohérente.".into());
                            }
                            output.as_mut().ok_or("Sortie DSD absente.")?.finish()?;
                            eof = Some(frames);
                            progress = Instant::now();
                        }
                        Some("recorded" | "saved") => update(state, |s| s.confirmed = true)?,
                        Some("error") => return Err(protocol::failure(&value)),
                        _ => return Err("Message DSD Aède inconnu.".into()),
                    }
                }
                Ok(Message::Binary(bytes)) => {
                    if seeking {
                        continue;
                    }
                    let format = header.ok_or("DSD reçu avant son format.")?;
                    if eof.is_some() {
                        return Err("DSD reçu après sa fin.".into());
                    }
                    pending = wire::payload(&bytes, format.wire.channels())?;
                    pending_at = 0;
                    sent = sent
                        .checked_add((pending.len() / format.wire.channels()) as u64)
                        .filter(|frames| *frames <= format.frames())
                        .ok_or("Le flux DSD dépasse sa longueur annoncée.")?;
                    progress = Instant::now();
                }
                Ok(Message::Ping(bytes)) => socket
                    .send(Message::Pong(bytes))
                    .map_err(|_| "Flux DSD interrompu.")?,
                Ok(Message::Pong(_)) => {}
                Ok(Message::Close(_)) | Err(tungstenite::Error::ConnectionClosed) => {
                    if eof.is_some()
                        && final_ack
                        && state
                            .lock()
                            .map_err(|_| "État audio indisponible.")?
                            .confirmed
                    {
                        closed = true;
                    } else {
                        return Err("Le flux DSD a été fermé avant sa fin ou sans confirmation de l’écoute.".into());
                    }
                }
                Err(error) if socket::transient(&error) => {}
                Err(_) => return Err("Connexion DSD interrompue.".into()),
                _ => return Err("Trame DSD inattendue.".into()),
            }
        }
    })();
    let retired = close(&mut output, state, reference, occurrence);
    // Restoration can fail after a successful native handoff. History still
    // receives the final consumed count, while both failures remain visible.
    let frames = output.as_ref().map_or(0, |sink| sink.consumed());
    let stopped = if !closed
        && !final_ack
        && !seeking
        && (result.as_ref().is_ok_and(|command| command.is_some())
            || (result.is_err() && header.is_some()))
    {
        super::stream::stop(&mut socket, epoch, frames, state)
    } else {
        Ok(())
    };
    if seeking {
        // The server may already await reset_ack for an unknown new epoch.
        // Closing cancels that inaudible visit without an invalid old-epoch ACK.
        let _ = socket.close(None);
    }
    // Failed connection/source admission owns no DAC; failed cleanup still requires acknowledgement.
    update(state, |s| {
        s.retirement_confirmed = original.is_none() && retired.is_ok() && stopped.is_ok();
    })?;
    let mut errors = Vec::new();
    if let Err(error) = result.as_ref() {
        errors.push(error.clone());
    }
    for error in [retired.err(), stopped.err()].into_iter().flatten() {
        if !errors.contains(&error) {
            errors.push(error);
        }
    }
    if errors.is_empty() {
        // Pause and output replacement keep this occurrence. A seek not yet
        // published by a new format is still the user's resume destination,
        // just like a seek queued while the actor is already paused. Retain
        // its ticket after retirement, without counting the skipped prefix.
        if matches!(
            result.as_ref(),
            Ok(Some(Command::Pause | Command::Output(_)))
        ) {
            let pending = match deferred.as_ref() {
                Some(Command::Seek(position, ticket)) => Some((*position, *ticket)),
                _ => match (target, seek_ticket) {
                    (Some(Target::Ms(position)), Some(ticket)) => Some((position, ticket)),
                    _ => None,
                },
            };
            if let Some((position, ticket)) = pending {
                update(state, |s| {
                    s.position = position;
                    s.dsd = None;
                    s.seek_id = ticket;
                })?;
            }
        }
        result
    } else {
        Err(errors.join("; "))
    }
}
#[cfg(test)]
#[path = "dop_stream_tests.rs"]
mod tests;
