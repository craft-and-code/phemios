//! Continuous native output; prebuffered voices never become listening history before rendering.
use super::crossfade_mix::{VoiceSlot, audible, blend, overlap, played};
use super::crossfade_source::{Packet, Source};
use super::output::{Output, Signals};
use super::{Command, State, protocol, update};
use crate::network::Client;
use std::collections::VecDeque;
use std::sync::{
    Arc, Mutex,
    atomic::Ordering,
    mpsc::{Receiver, TryRecvError},
};
use std::time::{Duration, Instant};
struct Voice {
    source: Source,
    policy: super::Policy,
    format: Option<protocol::Format>,
    frames: VecDeque<[f32; 2]>,
    ended: bool,
    failure: Option<String>,
    index: usize,
    start: Option<u64>,
    supplied: u64,
}
impl Voice {
    fn open(
        client: &Client,
        reference: String,
        index: usize,
        output: (u32, super::Policy),
        position: u64,
    ) -> Self {
        Self {
            source: Source::open(client, reference, output.0, position, output.1),
            policy: output.1,
            format: None,
            frames: VecDeque::new(),
            ended: false,
            failure: None,
            index,
            start: None,
            supplied: 0,
        }
    }
    fn poll(&mut self) -> Result<(), String> {
        if let Some(error) = &self.failure {
            return Err(error.clone());
        }
        while self.frames.len() < 16384 {
            match self.source.try_recv() {
                Ok(Ok(Packet::Format(format))) if self.format.is_none() => {
                    self.format = Some(format)
                }
                Ok(Ok(Packet::Samples(frames))) if self.format.is_some() && !self.ended => {
                    self.frames.extend(frames)
                }
                Ok(Ok(Packet::End)) if !self.ended => self.ended = true,
                Ok(Err(error)) => return Err(error),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) if self.ended => break,
                Err(TryRecvError::Disconnected) => {
                    return Err("Le flux de fondu a été interrompu.".into());
                }
                _ => return Err("Séquence du fondu invalide.".into()),
            }
        }
        Ok(())
    }
    fn poll_preload(&mut self) -> Result<(), String> {
        // A reserved incoming voice is no longer a speculative preload:
        // failures must interrupt the active overlap rather than time out.
        if self.start.is_some() {
            return self.poll();
        }
        if self.failure.is_none()
            && let Err(error) = self.poll()
        {
            self.failure = Some(error);
        }
        Ok(())
    }
    // Cancellation must not depend on whether the mixer observed the worker's
    // error packet first. An unplayed visit has no consumed audio to confirm.
    fn retire(&mut self) -> Result<bool, String> {
        match self.source.retire() {
            Err(_) if self.start.is_none() && self.supplied == 0 => Ok(true),
            result => result,
        }
    }
    fn finish(&mut self) -> Result<(), String> {
        match self.source.finish() {
            Err(_) if self.start.is_none() && self.supplied == 0 => Ok(()),
            result => result,
        }
    }
    fn acknowledge(&self, consumed: u64) {
        self.source.clock.consumed.store(
            played(consumed, self.start, self.supplied),
            Ordering::Relaxed,
        );
    }
    fn position(&self, consumed: u64, rate: u32) -> u64 {
        self.format.as_ref().map_or(0, |format| format.position)
            + played(consumed, self.start, self.supplied) * 1000 / u64::from(rate)
    }
}
struct Mixer<'a> {
    client: &'a Client,
    state: &'a Mutex<State>,
    signals: &'a Arc<Signals>,
    output: Output,
    policy: super::Policy,
    current: Voice,
    next: Option<Voice>,
    retired: Option<Voice>,
    sent: u64,
    mixing: Option<(u64, u64)>,
    progress: Instant,
    last_consumed: u64,
    seek_ticket: Option<u64>,
    pending_seek: Option<(u64, u64)>,
}
impl Mixer<'_> {
    fn audible_slot(&self, consumed: u64) -> VoiceSlot {
        audible(
            consumed,
            self.current.start,
            self.next.as_ref().and_then(|voice| voice.start),
            self.retired
                .as_ref()
                .is_some_and(|voice| voice.start.is_some()),
        )
    }
    fn tick(&mut self) -> Result<(), String> {
        let consumed = self.output.consumed.load(Ordering::Relaxed);
        if consumed != self.last_consumed {
            self.progress = Instant::now();
            self.last_consumed = consumed;
        }
        for voice in [&self.current]
            .into_iter()
            .chain(self.next.iter())
            .chain(self.retired.iter())
        {
            voice.acknowledge(consumed);
        }
        let audible = match self.audible_slot(consumed) {
            VoiceSlot::Next => self.next.as_ref().ok_or("Voix du fondu indisponible.")?,
            VoiceSlot::Retired => self.retired.as_ref().ok_or("Voix du fondu indisponible.")?,
            VoiceSlot::Current => &self.current,
        };
        let protected = if self.mixing.is_some()
            || self
                .retired
                .as_ref()
                .is_some_and(|voice| voice.start.is_some())
        {
            [&self.current]
                .into_iter()
                .chain(self.next.iter())
                .chain(self.retired.iter())
                .filter(|voice| voice.start.is_some())
                .map(|voice| voice.index)
                .collect()
        } else {
            Vec::new()
        };
        update(self.state, |s| {
            s.protected = protected;
            s.index = audible.index;
            s.reference = s.tracks[audible.index].clone();
            if let Some(format) = &audible.format {
                s.position = audible.position(consumed, self.output.rate);
                s.duration = format.duration;
            }
            s.rate = self.output.rate;
            if audible.start.is_some_and(|start| start <= consumed)
                && !self.signals.paused.load(Ordering::Relaxed)
            {
                s.status = "playing";
                if let Some(ticket) = self.seek_ticket.take() {
                    s.seek_id = ticket;
                }
            }
        })?;
        if self.output.failed.load(Ordering::Relaxed) {
            return Err("La sortie audio a été interrompue.".into());
        }
        if self.progress.elapsed() > Duration::from_secs(12) {
            return Err("Le flux de fondu ne progresse plus.".into());
        }
        if let Some(old) = &mut self.retired
            && played(consumed, old.start, old.supplied) == old.supplied
            && old.retire()?
        {
            self.retired = None;
        }
        Ok(())
    }
    fn successor(&self) -> Result<Option<usize>, String> {
        let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
        let next = if state.repeat == "one" {
            Some(self.current.index)
        } else {
            state
                .queue
                .iter()
                .position(|index| *index == self.current.index)
                .and_then(|offset| state.queue.get(offset + 1).copied())
                .or_else(|| {
                    (state.repeat == "all")
                        .then(|| state.queue.first().copied())
                        .flatten()
                })
        };
        Ok(next)
    }
    fn prepare(&mut self, ms: u64) -> Result<(), String> {
        if self.mixing.is_some() || self.retired.is_some() {
            return Ok(());
        }
        let successor = self.successor()?;
        if self
            .next
            .as_ref()
            .is_some_and(|voice| Some(voice.index) != successor)
            && let Some(mut voice) = self.next.take()
        {
            // A removed preload has no audible identity, but its confirmation
            // uses the same bounded retirement slot as a completed voice.
            let _ = voice.retire()?;
            self.retired = Some(voice);
            return Ok(());
        }
        let remaining = self.current.format.as_ref().and_then(|format| {
            format.duration.map(|duration| {
                duration.saturating_sub(
                    format.position + self.current.supplied * 1000 / u64::from(self.output.rate),
                )
            })
        });
        if self.next.is_none()
            && (self.current.ended || remaining.is_some_and(|value| value <= ms + 3000))
            && let Some(index) = successor
            && let Some(reference) = preload_reference(self.state, index)?
        {
            self.next = Some(Voice::open(
                self.client,
                reference,
                index,
                (self.output.rate, self.policy),
                0,
            ));
        }
        Ok(())
    }
    fn finish(&mut self) -> Result<(), String> {
        self.signals.paused.store(true, Ordering::Relaxed);
        self.output.freeze()?;
        self.tick()?;
        let mut failure = None;
        for voice in [&mut self.current]
            .into_iter()
            .chain(self.next.iter_mut())
            .chain(self.retired.iter_mut())
        {
            if let Err(error) = voice.finish() {
                failure = Some(error);
            }
        }
        if let Some(error) = failure {
            return Err(error);
        }
        update(self.state, |state| {
            state.confirmed = true;
            state.protected.clear();
        })
    }
    fn seek(&mut self, position: u64, ticket: u64) -> Result<(), String> {
        self.signals.paused.store(true, Ordering::Relaxed);
        self.signals.finished.store(false, Ordering::Release);
        let consumed = self.output.reset()?;
        for voice in [&self.current]
            .into_iter()
            .chain(self.next.iter())
            .chain(self.retired.iter())
        {
            voice.acknowledge(consumed);
        }
        match self.audible_slot(consumed) {
            VoiceSlot::Next => {
                let next = self.next.take().ok_or("Voix du fondu indisponible.")?;
                self.next = Some(std::mem::replace(&mut self.current, next));
            }
            VoiceSlot::Retired => {
                let old = self.retired.take().ok_or("Voix du fondu indisponible.")?;
                self.retired = Some(std::mem::replace(&mut self.current, old));
            }
            VoiceSlot::Current => {}
        }
        for voice in self.next.iter_mut().chain(self.retired.iter_mut()) {
            voice.finish()?;
        }
        self.current.source.seek(
            position,
            played(consumed, self.current.start, self.current.supplied),
        )?;
        self.current.format = None;
        self.current.frames.clear();
        self.current.ended = false;
        self.current.start = None;
        self.current.supplied = 0;
        self.next = None;
        self.retired = None;
        self.mixing = None;
        self.sent = 0;
        self.last_consumed = 0;
        self.progress = Instant::now();
        self.seek_ticket = Some(ticket);
        update(self.state, |s| {
            s.position = position;
            s.status = "connecting";
            s.confirmed = false;
        })
    }
    fn run(
        &mut self,
        mut ms: u64,
        commands: &Receiver<Command>,
    ) -> Result<Option<Command>, String> {
        ms = fade_duration(self.policy, ms);
        loop {
            if self.sent.is_multiple_of(256)
                || self.current.frames.is_empty()
                || self.output.producer.slots() == 0
            {
                self.tick()?;
                match commands.try_recv() {
                    Ok(Command::Crossfade(value)) => {
                        ms = fade_duration(self.policy, value);
                        update(self.state, |s| s.crossfade_ms = value)?;
                    }
                    Ok(Command::Policy(value)) => {
                        // Do not reconnect audible visits or discard rendered
                        // overlap. Already prepared audio keeps its captured policy.
                        self.policy = value;
                        ms = fade_duration(
                            value,
                            self.state
                                .lock()
                                .map_err(|_| "État audio indisponible.")?
                                .crossfade_ms,
                        );
                        update(self.state, |s| s.policy = value)?;
                    }
                    Ok(Command::Seek(position, ticket)) => {
                        if self.current.format.is_some() {
                            self.seek(position, ticket)?;
                        } else {
                            self.pending_seek = Some((position, ticket));
                        }
                        continue;
                    }
                    Ok(command) => return Ok(Some(command)),
                    Err(TryRecvError::Disconnected) => return Ok(Some(Command::Stop)),
                    Err(TryRecvError::Empty) => {}
                }
                self.current.poll()?;
                if self.current.format.is_some()
                    && let Some((position, ticket)) = self.pending_seek.take()
                {
                    self.seek(position, ticket)?;
                    continue;
                }
                self.prepare(ms)?;
                if let Some(next) = &mut self.next {
                    next.poll_preload()?;
                }
            }
            if self.current.ended && self.current.frames.is_empty() {
                if self.next.as_ref().is_some_and(|next| {
                    !self
                        .state
                        .lock()
                        .is_ok_and(|state| state.queue.contains(&next.index))
                }) {
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                // A failed future visit must not truncate already queued audio.
                // Drain the current track before reporting that next-track error.
                if let Some(error) = self.next.as_ref().and_then(|voice| voice.failure.as_ref()) {
                    self.signals.finished.store(true, Ordering::Release);
                    if self.output.consumed.load(Ordering::Relaxed) == self.sent {
                        return Err(error.clone());
                    }
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                if let Some(mut next) = self.next.take() {
                    if !super::removal::reserve_mix(self.state, self.current.index, next.index)? {
                        self.next = Some(next);
                        continue;
                    }
                    self.signals.finished.store(false, Ordering::Release);
                    next.start.get_or_insert(self.sent);
                    self.retired = Some(std::mem::replace(&mut self.current, next));
                    self.mixing = None;
                    continue;
                }
                if self.successor()?.is_some() {
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                self.signals.finished.store(true, Ordering::Release);
                if self.output.consumed.load(Ordering::Relaxed) == self.sent {
                    return Ok(None);
                }
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            if self.current.frames.is_empty() || self.current.format.is_none() {
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            if self.mixing.is_none()
                && let Some(next) = &mut self.next
                && self.current.policy == self.policy
                && next.policy == self.policy
                && next.failure.is_none()
                && !next.frames.is_empty()
            {
                let position = self
                    .current
                    .format
                    .as_ref()
                    .map_or(0, |format| format.position);
                let duration = self
                    .current
                    .format
                    .as_ref()
                    .and_then(|format| format.duration);
                let fade = overlap(
                    ms,
                    self.output.rate,
                    duration,
                    next.format.as_ref().and_then(|format| format.duration),
                    position,
                );
                let remaining = duration
                    .map_or(u64::MAX, |duration| {
                        duration.saturating_sub(position) * u64::from(self.output.rate) / 1000
                    })
                    .saturating_sub(self.current.supplied);
                if fade > 0 && remaining <= fade {
                    if !super::removal::reserve_mix(self.state, self.current.index, next.index)? {
                        continue;
                    }
                    next.start = Some(self.sent);
                    self.mixing = Some((0, remaining.max(1)));
                }
            }
            if self.mixing.is_some()
                && self
                    .next
                    .as_ref()
                    .is_none_or(|voice| voice.frames.is_empty())
            {
                if self.next.as_ref().is_some_and(|voice| voice.ended) {
                    return Err("Durée audio incohérente pendant le fondu.".into());
                }
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            if self.output.producer.slots() == 0 {
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            let Some(mut frame) = self.current.frames.pop_front() else {
                continue;
            };
            self.current.start.get_or_insert(self.sent);
            self.current.supplied += 1;
            if let Some((cursor, total)) = &mut self.mixing
                && let Some(next) = &mut self.next
                && let Some(incoming) = next.frames.pop_front()
            {
                frame = blend(frame, incoming, *cursor, *total);
                *cursor += 1;
                next.supplied += 1;
            }
            self.output
                .producer
                .push(frame)
                .map_err(|_| "Tampon du fondu indisponible.".to_owned())?;
            self.sent += 1;
            if self.sent == 1 {
                self.signals.paused.store(false, Ordering::Relaxed);
            }
        }
    }
}
pub(super) fn stream(
    client: &Client,
    initial: (usize, u64),
    route: (&str, super::Policy),
    ms: u64,
    commands: &Receiver<Command>,
    state: &Mutex<State>,
    signals: &Arc<Signals>,
) -> Result<Option<Command>, String> {
    let (device, policy) = route;
    signals.paused.store(true, Ordering::Relaxed);
    let reference = state.lock().map_err(|_| "État audio indisponible.")?.tracks[initial.0].clone();
    let preferred = match super::music_clock::prepare(client, &reference, policy, commands)? {
        super::music_clock::Prepared::Rate(rate) => rate,
        super::music_clock::Prepared::Control(command) => return Ok(Some(command)),
    };
    let output = Output::open_preferred(device, signals.clone(), preferred)?;
    let current = Voice::open(
        client,
        reference,
        initial.0,
        (output.rate, policy),
        initial.1,
    );
    let mut mixer = Mixer {
        client,
        state,
        signals,
        output,
        policy,
        current,
        next: None,
        retired: None,
        sent: 0,
        mixing: None,
        progress: Instant::now(),
        last_consumed: 0,
        seek_ticket: None,
        pending_seek: None,
    };
    let result = mixer.run(ms, commands);
    let stopped = mixer.finish();
    result.and_then(|command| stopped.map(|()| command))
}

// Recheck the captured successor at the last point before opening its source.
fn preload_reference(state: &Mutex<State>, index: usize) -> Result<Option<String>, String> {
    let state = state.lock().map_err(|_| "État audio indisponible.")?;
    Ok(if state.queue.contains(&index) {
        state.tracks.get(index).cloned()
    } else {
        None
    })
}

#[cfg(test)]
#[path = "crossfade_tests.rs"]
mod tests;

/// A retained duration never enables overlap on an unprocessed stream.
fn fade_duration(policy: super::Policy, requested: u64) -> u64 {
    if matches!(policy, super::Policy::Dsp) {
        requested
    } else {
        0
    }
}
