//! Continuous native output; prebuffered voices never become listening history before rendering.
#[path = "crossfade_processing.rs"]
mod continuity;
#[path = "crossfade_post.rs"]
mod post;
#[path = "crossfade_speakers.rs"]
mod speakers;
use super::crossfade_mix::{VoiceSlot, audible, blend, overlap, played};
use super::output::{Output, Signals};
use super::processing::Processing;
use super::voice::Voice;
use super::{Command, Policy, State, update};
use crate::network::Client;
use std::sync::{
    Arc, Mutex,
    atomic::Ordering,
    mpsc::{Receiver, TryRecvError},
};
use std::time::{Duration, Instant};
struct Mixer<'a> {
    device: String,
    speakers_admitted: bool,
    client: &'a Client,
    processing: Processing,
    post: Option<super::post_processing::Post>,
    filter_token: Option<Arc<()>>,
    delivered: u64,
    last_source: Option<usize>,
    next_token: usize,
    state: &'a Mutex<State>,
    signals: &'a Arc<Signals>,
    output: Output,
    policy: super::Policy,
    current: Voice,
    next: Option<Voice>,
    retired: Option<Voice>,
    retiring: Vec<Voice>,
    sent: u64,
    mixing: Option<(u64, u64)>,
    progress: Instant,
    last_consumed: u64,
    seek_ticket: Option<u64>,
    pending_seek: Option<(u64, u64)>,
    filter_guard_until: u64,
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
        retire_voices(&mut self.retiring, self.state)?;
        let requested = {
            let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            if self
                .filter_token
                .as_ref()
                .is_some_and(|token| Arc::ptr_eq(token, &state.dsp_token))
            {
                None
            } else {
                Some((state.dsp_token.clone(), state.dsp.clone()))
            }
        };
        let defer_filters = if let Some(post) = &self.post {
            let diagnostics = post.diagnostics();
            let long_filters = post::needs_preparation_reserve(
                &diagnostics,
                post.active_profile().impulse.is_some()
                    || requested
                        .as_ref()
                        .is_some_and(|(_, s)| s.effects.impulse.is_some()),
            );
            let replacing = long_filters
                && requested.as_ref().is_some_and(|(_, s)| {
                    let mut target = s.effects.clone();
                    target.ceiling_db = self.current.settings.effects.ceiling_db;
                    &target != post.active_profile()
                })
                && !post.is_finished();
            let preparing = replacing
                || self.sent < self.filter_guard_until
                || (long_filters && diagnostics.filter_transition_frames != 0);
            self.output.update_live_lead(long_filters, preparing);
            let defer =
                replacing && self.delivered != 0 && !self.output.ready_for_filter_preparation();
            if replacing && !defer {
                // A target coalesced during a fade may be warmed by a later push.
                self.filter_guard_until =
                    self.sent.saturating_add(u64::from(self.output.rate) / 10);
            }
            defer
        } else {
            false
        };
        if let Some((token, desired)) = requested
            && !defer_filters
        {
            for voice in std::iter::once(&mut self.current)
                .chain(self.next.iter_mut())
                .chain(self.retired.iter_mut())
            {
                post::update_live_controls(
                    voice,
                    &mut self.processing,
                    &desired,
                    self.post.as_mut(),
                    self.last_source,
                )?;
            }
            if let Some(post) = &mut self.post {
                post::update_live_filters(
                    post,
                    &self.current.settings,
                    &desired,
                    self.output.rate,
                )?;
            }
            self.filter_token = Some(token);
        }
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
        let protected = if self.next.as_ref().is_some_and(|v| v.reserved)
            || self.mixing.is_some()
            || self
                .retired
                .as_ref()
                .is_some_and(|voice| voice.start.is_some())
        {
            [&self.current]
                .into_iter()
                .chain(self.next.iter())
                .chain(self.retired.iter())
                .filter(|voice| voice.start.is_some() || voice.reserved)
                .map(|voice| voice.index)
                .collect()
        } else {
            Vec::new()
        };
        let guarded = self.post.as_ref().map_or(0, |p| p.guarded_samples());
        let preparation = audible_preparation(audible)?;
        let protection = self.post.as_ref().and_then(|p| p.stats());
        let preventive = if audible.settings.requires_post() && audible.format.is_some() {
            Some(audible.headroom()?)
        } else {
            None
        };
        let diagnostics = self.post.as_ref().map(|p| p.diagnostics());
        let evidence = audible.source.clock.evidence.lock().ok().map(|e| {
            aede_audio::integrity::evidence_json(
                e.source.clone(),
                e.transport.clone(),
                Some(self.output.health()),
            )
        });
        let chain = audible
            .format
            .as_ref()
            .filter(|f| {
                super::chain::due(
                    self.state,
                    &format!("music/{}/{}", audible.token, f.epoch),
                    self.output.diagnostic_revision,
                )
                .is_ok_and(|due| due)
            })
            .map(|format| {
                let mut profile = if audible.policy == Policy::Dsp {
                    audible.settings.clone()
                } else {
                    aede_audio::playback::PlaybackProfile::neutral()
                };
                if let Some(post) = &self.post {
                    profile.effects = post.active_profile().clone();
                }
                let mut observed = super::chain::Observed::pcm(
                    format!("music/{}/{}", audible.token, format.epoch),
                    "catalogue",
                    self.output.chain_endpoint(),
                    aede_audio::dsp::PcmFormat::with_layout(format.rate, format.layout)
                        .map_err(|e| e.to_string())?,
                    super::chain::useful_bits(
                        format.source_bits(),
                        format
                            .source_precision
                            .as_ref()
                            .is_some_and(|p| p["floating"] == true),
                    ),
                    audible.policy.name(),
                    profile,
                    f64::from_bits(self.signals.volume.load(Ordering::Relaxed)),
                    diagnostics,
                );
                if audible.policy == Policy::Dsp
                    && format.album_dsp.as_ref().is_some_and(|p| p.active())
                {
                    observed.value["effects"]
                        .as_array_mut()
                        .ok_or("Observations DSP invalides.")?
                        .push(serde_json::json!("album_correction"));
                }
                if self.mixing.is_some() {
                    observed.value["effects"]
                        .as_array_mut()
                        .ok_or("Observations DSP invalides.")?
                        .push(serde_json::json!("crossfade"));
                }
                Ok::<_, String>(observed)
            })
            .transpose()?;
        update(self.state, |s| {
            if let Some(chain) = chain {
                super::chain::Observed::replace(&mut s.chain, chain);
                s.chain_open = true;
                s.original_chain = None;
            }
            s.preparation = preparation;
            s.diagnostics = diagnostics;
            s.playback_evidence = evidence;
            s.guarded_samples = guarded;
            s.protection = protection;
            s.preventive = preventive;
            s.protected = protected;
            s.index = audible.index;
            s.reference = s.tracks[audible.index].clone();
            if let Some(format) = &audible.format {
                s.position = audible.position(consumed, self.output.rate);
                s.duration = format.duration;
            }
            s.rate = self.output.rate;
            if audible.format.is_none() {
                s.status = "connecting";
            } else if audible.start.is_some_and(|start| start <= consumed)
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
        if progress_stalled(
            self.progress,
            consumed,
            self.delivered,
            &self.current,
            self.next.as_ref(),
        )? {
            return Err("Le flux de fondu ne progresse plus.".into());
        }
        if let Some(old) = &mut self.retired
            && played(consumed, old.start, old.supplied) == old.supplied
            && retire_voice(self.state, old)?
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
        if self.mixing.is_some() || self.retired.is_some() || !self.retiring.is_empty() {
            return Ok(());
        }
        let successor = self.successor()?;
        if self
            .next
            .as_ref()
            .is_some_and(|voice| voice.superseded(successor))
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
            && (self.current.source_ended
                || self.current.ended
                || remaining.is_some_and(|value| value <= ms + 3000))
            && let Some(index) = successor
            && let Some(reference) = preload_reference(self.state, index)?
        {
            self.next = Some(Voice::open_with_profile(
                self.client,
                reference,
                index,
                (
                    self.output.rate,
                    self.policy,
                    self.captured_settings()?,
                    fade_duration(self.policy, ms) > 0,
                ),
                0,
                self.next_token,
                {
                    let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
                    (
                        state.assume_alac_layout,
                        state.dsd_pcm_rate.unwrap_or(88200),
                        state.measure_album_normalization,
                    )
                },
            ));
            self.next_token = self
                .next_token
                .checked_add(1)
                .ok_or("Identité de piste épuisée.")?;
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
            .chain(self.retiring.iter_mut())
        {
            if let Err(error) = voice.finish() {
                failure = Some(error);
            }
            publish_history(self.state, voice)?;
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
        // At most two obsolete voices remain owned while their saved replies arrive.
        // No successor is opened until this list drains; seek audio need not await history.
        self.retiring.extend(self.next.take());
        self.retiring.extend(self.retired.take());
        retire_voices(&mut self.retiring, self.state)?;
        self.current
            .source
            .seek(position, self.current.native_played(consumed))?;
        self.current.format = None;
        self.current.frames.clear();
        self.current.raw.clear();
        self.current.source_ended = false;
        self.current.started_processing = false;
        self.current.sealed = false;
        self.current.reserved = false;
        self.current.received = 0;
        self.current.converted = 0;
        self.current.tail_frames = 0;
        self.current.own = None;
        self.processing =
            Processing::with_quality(self.output.rate, self.current.settings.render.quality);
        if let Some(post) = &self.post {
            self.last_source = None;
            self.filter_token = None;
            self.post = Some(super::post_processing::Post::with_channels(
                self.output.rate,
                usize::from(self.current.output_layout.channels()),
                post.profile().clone(),
                f64::from_bits(self.signals.volume.load(Ordering::Relaxed)),
            )?);
        }
        self.delivered = 0;
        self.signals.decoded_reserve.store(0, Ordering::Release);
        self.signals.short_prefill.store(false, Ordering::Release);
        self.current.ended = false;
        self.current.start = None;
        self.current.supplied = 0;
        self.next = None;
        self.retired = None;
        self.mixing = None;
        self.sent = 0;
        self.filter_guard_until = 0;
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
                || (self.mixing.is_some()
                    && self.next.as_ref().is_some_and(|v| v.frames.is_empty()))
                || self.output.render_slots() == 0
            {
                self.tick()?;
                match super::next_command(commands, self.signals) {
                    Ok(Command::Crossfade(value)) => {
                        ms = fade_duration(self.policy, value);
                        update(self.state, |s| s.crossfade_ms = value)?;
                    }
                    Ok(Command::Policy(value)) => {
                        // Volume/quantization ownership cannot change beneath queued PCM.
                        // Entering DSP needs its live-ready stage even with neutral filters.
                        if self.post.is_some() || value == super::Policy::Dsp {
                            return Ok(Some(Command::Policy(value)));
                        }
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
                admit_prepared(
                    &mut self.progress,
                    self.output.consumed.load(Ordering::Relaxed),
                    self.delivered,
                    &mut self.current,
                );
                self.admit_speakers()?;
                if let Some(format) = &self.current.format {
                    self.output.validate_presentation_source(
                        format.rate,
                        format.layout,
                        self.current.settings.render.output_rate,
                        format.source_precision.as_ref(),
                    )?;
                }
                if self.current.format.is_some()
                    && let Some((position, ticket)) = self.pending_seek.take()
                {
                    self.seek(position, ticket)?;
                    continue;
                }
                self.prepare(ms)?;
                if let Some(next) = &mut self.next {
                    next.output_layout = self.current.output_layout;
                    next.poll_preload()?;
                    if let Some(format) = &next.format
                        && next.failure.is_none()
                        && !self.output.presentation_boundary(
                            format.rate,
                            format.layout,
                            next.settings.render.output_rate,
                        )
                        && let Err(error) = self.output.validate_presentation_source(
                            format.rate,
                            format.layout,
                            next.settings.render.output_rate,
                            format.source_precision.as_ref(),
                        )
                    {
                        next.failure = Some(error);
                    }
                    admit_prepared(
                        &mut self.progress,
                        self.output.consumed.load(Ordering::Relaxed),
                        self.delivered,
                        next,
                    );
                }
                self.process_sources()?;
                if self.post.is_some() {
                    self.signals
                        .decoded_reserve
                        .store(self.decoded_reserve(), Ordering::Release);
                }
            }
            self.deliver_processed()?;
            if self.post.as_ref().is_some_and(|p| p.buffered() > 0) {
                std::thread::sleep(Duration::from_millis(1));
                continue;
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
                if let Some(error) = self
                    .next
                    .as_ref()
                    .and_then(|voice| voice.failure.as_ref())
                    .cloned()
                {
                    self.finish_processed()?;
                    self.deliver_processed()?;
                    post::signal_end(self.signals, self.sent, self.delivered, self.post.as_ref());
                    if self.output.consumed.load(Ordering::Relaxed) == self.sent {
                        return Err(error.clone());
                    }
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                if self.next.as_ref().is_some_and(|next| {
                    self.current.changes_speakers(next)
                        || next.format.as_ref().is_some_and(|format| {
                            self.output.presentation_boundary(
                                format.rate,
                                format.layout,
                                next.settings.render.output_rate,
                            )
                        })
                }) {
                    self.finish_processed()?;
                    self.deliver_processed()?;
                    post::signal_end(self.signals, self.sent, self.delivered, self.post.as_ref());
                    if self.output.consumed.load(Ordering::Relaxed) == self.sent {
                        // Natural group completion lets the actor advance its current queue.
                        // A preloaded index may have been removed or reordered during cleanup.
                        return Ok(None);
                    }
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                if let Some(mut next) = self.next.take() {
                    if !super::removal::reserve_mix(self.state, self.current.index, next.index)? {
                        self.next = Some(next);
                        continue;
                    }
                    if self.post.as_ref().is_some_and(|p| p.is_finished()) {
                        let profile = self
                            .post
                            .as_ref()
                            .ok_or("Profil DSP absent.")?
                            .profile()
                            .clone();
                        self.last_source = None;
                        self.filter_token = None;
                        self.post = Some(super::post_processing::Post::with_channels(
                            self.output.rate,
                            usize::from(self.current.output_layout.channels()),
                            profile,
                            f64::from_bits(self.signals.volume.load(Ordering::Relaxed)),
                        )?);
                    }
                    self.signals.short_prefill.store(false, Ordering::Release);
                    self.signals.finished.store(false, Ordering::Release);
                    next.start.get_or_insert(self.sent);
                    self.retired = Some(std::mem::replace(&mut self.current, next));
                    self.mixing = None;
                    continue;
                }
                if self.successor()?.is_some() {
                    if let Some(retired) = &self.retired {
                        let boundary = retired.start.unwrap_or(0).saturating_add(retired.supplied);
                        // Enough output may already exist to retire the old
                        // visit. Do not flush a healthy FIR just to fill the
                        // normal 100 ms startup reserve for short sources.
                        if self.delivered < boundary {
                            self.finish_processed()?;
                            self.deliver_processed()?;
                        }
                        self.signals.short_prefill.store(true, Ordering::Release);
                    }
                    std::thread::sleep(Duration::from_millis(2));
                    continue;
                }
                self.finish_processed()?;
                self.deliver_processed()?;
                post::signal_end(self.signals, self.sent, self.delivered, self.post.as_ref());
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
                && !self.next.as_ref().is_some_and(|next| {
                    self.current.changes_speakers(next)
                        || next.format.as_ref().is_some_and(|format| {
                            self.output.presentation_boundary(
                                format.rate,
                                format.layout,
                                next.settings.render.output_rate,
                            )
                        })
                })
                && let Some(next) = &mut self.next
                && self.current.independent
                && next.independent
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
            if self.output.render_slots() == 0 {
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
            self.sent += 1;
            let source = if self.mixing.is_none() {
                Some(self.current.token)
            } else {
                None
            };
            if source != self.last_source {
                if let Some(post) = &mut self.post {
                    post.observe_source_controls(if source.is_some() {
                        self.current.source_controls()?
                    } else {
                        None
                    })?;
                }
                self.last_source = source;
            }
            if let Some(post) = &mut self.post {
                post.push(
                    frame,
                    f64::from_bits(self.signals.volume.load(Ordering::Relaxed)),
                )?;
                self.deliver_processed()?;
            } else {
                self.output
                    .producer
                    .push(frame)
                    .map_err(|_| "Tampon du fondu indisponible.".to_owned())?;
                self.delivered += 1;
                if self.delivered == 1 {
                    self.signals.paused.store(false, Ordering::Relaxed);
                }
            }
        }
    }
}
// Preparation may postpone an idle source wait, never an unconsumed device buffer.
fn audible_preparation(voice: &Voice) -> Result<Option<&'static str>, String> {
    Ok((voice.format.is_none() && voice.source.preparing_recent()?)
        .then_some("album_normalization"))
}
fn admit_prepared(progress: &mut Instant, consumed: u64, delivered: u64, voice: &mut Voice) {
    if let Some(at) = voice.prepared_at.take()
        && consumed == delivered
    {
        *progress = (*progress).max(at);
    }
}
fn progress_stalled(
    progress: Instant,
    consumed: u64,
    delivered: u64,
    current: &Voice,
    next: Option<&Voice>,
) -> Result<bool, String> {
    if consumed == delivered {
        let waiting = if current.format.is_none() {
            Some(current)
        } else if current.sealed && current.frames.is_empty() {
            next.filter(|voice| voice.format.is_none())
        } else {
            None
        };
        if let Some(voice) = waiting
            && voice.source.preparing_recent()?
        {
            return Ok(false);
        }
    }
    Ok(progress.elapsed() > Duration::from_secs(12))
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
    update(state, |s| s.retirement_confirmed = true)?;
    signals.paused.store(true, Ordering::Relaxed);
    let reference = state.lock().map_err(|_| "État audio indisponible.")?.tracks[initial.0].clone();
    let preferred = match super::music_clock::prepare(client, &reference, policy, commands)? {
        super::music_clock::Prepared::Rate(rate) => rate,
        super::music_clock::Prepared::Control(command) => return Ok(Some(command)),
    };
    let mut captured = state
        .lock()
        .map_err(|_| "État audio indisponible.")?
        .dsp
        .clone();
    if policy != super::Policy::Dsp {
        captured.effects = Default::default();
        captured.render = Default::default();
    }
    update(state, |s| s.retirement_confirmed = false)?;
    let output = Output::open_profile(
        device,
        signals.clone(),
        preferred,
        captured.render,
        policy == Policy::Dsp,
    )?;
    let (captured, post) = post::prepare_captured_output(
        captured,
        policy,
        output.rate,
        f64::from_bits(signals.volume.load(Ordering::Relaxed)),
    )?;
    signals.processed.store(post.is_some(), Ordering::Release);
    let current = Voice::open_with_profile(
        client,
        reference,
        initial.0,
        (output.rate, policy, captured, fade_duration(policy, ms) > 0),
        initial.1,
        0,
        {
            let state = state.lock().map_err(|_| "État audio indisponible.")?;
            (
                state.assume_alac_layout,
                state.dsd_pcm_rate.unwrap_or(88200),
                state.measure_album_normalization,
            )
        },
    );
    let mut mixer = Mixer {
        device: device.to_owned(),
        speakers_admitted: false,
        client,
        state,
        signals,
        processing: Processing::with_quality(output.rate, current.settings.render.quality),
        post,
        filter_token: None,
        delivered: 0,
        last_source: None,
        next_token: 1,
        output,
        policy,
        current,
        next: None,
        retired: None,
        retiring: Vec::new(),
        sent: 0,
        mixing: None,
        progress: Instant::now(),
        last_consumed: 0,
        seek_ticket: None,
        pending_seek: None,
        filter_guard_until: 0,
    };
    update(state, |s| {
        s.history_revision.get_or_insert(0);
    })?;
    let result = mixer.run(ms, commands);
    finish_visit(result, || mixer.finish(), state)
}

// Cleanup completes before the actor chooses whether to advance its live queue.
fn finish_visit(
    result: Result<Option<Command>, String>,
    retire: impl FnOnce() -> Result<(), String>,
    state: &Mutex<State>,
) -> Result<Option<Command>, String> {
    let stopped = retire();
    update(state, |s| s.retirement_confirmed = stopped.is_ok())?;
    match (result, stopped) {
        (Err(primary), Err(cleanup)) if primary != cleanup => Err(format!("{primary}\n{cleanup}")),
        (Err(error), _) | (_, Err(error)) => Err(error),
        (Ok(command), Ok(())) => Ok(command),
    }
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

// A durable visit can precede confirmation of the current track or even belong to a different one.
fn publish_history(state: &Mutex<State>, voice: &Voice) -> Result<(), String> {
    if voice.source.clock.recorded.swap(false, Ordering::AcqRel) {
        update(state, |s| {
            let revision = s.history_revision.get_or_insert(0);
            *revision = revision.saturating_add(1);
        })?;
    }
    Ok(())
}

// A partial failure can follow a valid recorded message for another segment of this voice.
fn retire_voice(state: &Mutex<State>, voice: &mut Voice) -> Result<bool, String> {
    let result = voice.retire();
    if !matches!(result, Ok(false)) {
        publish_history(state, voice)?;
    }
    result
}

// Poll only finished workers: history errors stay observable and handles remain bounded.
fn retire_voices(voices: &mut Vec<Voice>, state: &Mutex<State>) -> Result<(), String> {
    let mut index = 0;
    while index < voices.len() {
        if retire_voice(state, &mut voices[index])? {
            voices.swap_remove(index);
        } else {
            index += 1;
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "seek_retirement_tests.rs"]
mod seek_retirement_tests;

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
