//! One authenticated source retains its own clock while processing uses the device clock.
use super::{
    Policy,
    crossfade_mix::played,
    crossfade_source::{Packet, Source},
    dsp_settings::DspSettings,
    processing::{Part, Processing},
    protocol,
};
use crate::network::Client;
use std::{
    collections::VecDeque,
    sync::{atomic::Ordering, mpsc::TryRecvError},
    time::Instant,
};
pub(super) struct Voice {
    pub source: Source,
    pub policy: Policy,
    pub settings: DspSettings,
    pub token: usize,
    pub independent: bool,
    pub output_rate: u32,
    pub output_layout: aede_audio::dsp::ChannelLayout,
    pub format: Option<protocol::Format>,
    pub prepared_at: Option<Instant>,
    pub raw: VecDeque<[f32; 8]>,
    pub frames: VecDeque<[f32; 8]>,
    pub source_ended: bool,
    pub started_processing: bool,
    pub sealed: bool,
    pub reserved: bool,
    pub received: u64,
    pub converted: u64,
    pub tail_frames: u64,
    pub own: Option<Processing>,
    pub ended: bool,
    pub failure: Option<String>,
    pub index: usize,
    pub start: Option<u64>,
    pub supplied: u64,
}
impl Voice {
    #[cfg(test)]
    pub fn open(
        client: &Client,
        reference: String,
        index: usize,
        output: (u32, Policy, DspSettings, bool),
        position: u64,
        token: usize,
    ) -> Self {
        Self::open_with_layout_assumption(client, reference, index, output, position, token, false)
    }
    #[cfg(test)]
    pub fn open_with_layout_assumption(
        client: &Client,
        reference: String,
        index: usize,
        output: (u32, Policy, DspSettings, bool),
        position: u64,
        token: usize,
        assume_alac_layout: bool,
    ) -> Self {
        Self::open_with_profile(
            client,
            reference,
            index,
            output,
            position,
            token,
            (assume_alac_layout, 88200, false),
        )
    }
    pub fn open_with_profile(
        client: &Client,
        reference: String,
        index: usize,
        output: (u32, Policy, DspSettings, bool),
        position: u64,
        token: usize,
        decoding: (bool, u32, bool),
    ) -> Self {
        Self {
            source: Source::open_native_with_rate(
                client,
                reference,
                position,
                output.1,
                output.2.clone(),
                decoding,
            ),
            policy: output.1,
            settings: output.2,
            token,
            independent: output.3,
            output_rate: output.0,
            output_layout: aede_audio::dsp::ChannelLayout::STEREO,
            format: None,
            prepared_at: None,
            raw: VecDeque::new(),
            frames: VecDeque::new(),
            source_ended: false,
            started_processing: false,
            sealed: false,
            reserved: false,
            received: 0,
            converted: 0,
            tail_frames: 0,
            own: None,
            ended: false,
            failure: None,
            index,
            start: None,
            supplied: 0,
        }
    }
    /// Captured FIR lookahead cannot be discarded by a later queue/repeat edit.
    pub fn superseded(&self, successor: Option<usize>) -> bool {
        !self.reserved && Some(self.index) != successor
    }
    pub fn poll(&mut self) -> Result<(), String> {
        if let Some(error) = &self.failure {
            return Err(error.clone());
        }
        // Bound a single refill as well as the full reserve, so buffering several seconds
        // from a fast source cannot monopolize the mixer while the driver drains its ring.
        let raw_limit = if self.policy == Policy::Dsp
            && let Some(format) = &self.format
        {
            self.settings
                .render
                .buffer_frames(format.rate)?
                .min(self.raw.len().saturating_add(4096))
        } else {
            4096
        };
        while self.raw.len() < raw_limit && self.frames.len() < 16384 {
            match self.source.try_recv() {
                Ok(Ok(Packet::Format(format))) if self.format.is_none() => {
                    self.format = Some(format);
                    self.prepared_at = self.source.take_prepared_at();
                }
                Ok(Ok(Packet::Samples(frames))) if self.format.is_some() && !self.source_ended => {
                    self.received = self
                        .received
                        .checked_add(frames.len() as u64)
                        .ok_or("Longueur PCM invalide.")?;
                    self.raw.extend(frames);
                }
                Ok(Ok(Packet::End)) if !self.source_ended => self.source_ended = true,
                Ok(Err(error)) => return Err(error),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) if self.source_ended => break,
                Err(TryRecvError::Disconnected) => {
                    return Err("Le flux de fondu a été interrompu.".into());
                }
                _ => return Err("Séquence du fondu invalide.".into()),
            }
        }
        Ok(())
    }
    pub fn decoded_reserve(&self) -> usize {
        if self.source_ended {
            // A short track can fill the late-output queue before the mixer can signal EOF.
            return usize::MAX;
        }
        let Some(format) = &self.format else { return 0 };
        let converted =
            self.raw.len() as u64 * u64::from(self.output_rate) / u64::from(format.rate);
        self.frames.len().saturating_add(converted as usize)
    }
    pub fn poll_preload(&mut self) -> Result<(), String> {
        if self.start.is_some() || self.reserved {
            return self.poll();
        }
        if self.failure.is_none()
            && let Err(error) = self.poll()
        {
            self.failure = Some(error);
        }
        Ok(())
    }
    pub fn source_controls(
        &self,
    ) -> Result<Option<aede_audio::playback::PreparedControls>, String> {
        if self.policy != Policy::Dsp {
            return Ok(None);
        }
        self.settings
            .prepare_album(
                self.output_rate,
                self.settings.received_gain(
                    self.format.as_ref().and_then(|f| f.pcm_peak),
                    self.format
                        .as_ref()
                        .and_then(|f| f.normalization_reference_lufs),
                )?,
                self.format.as_ref().and_then(|f| f.album_dsp.as_deref()),
            )
            .map(Some)
    }
    pub fn album_filter(&self) -> Result<Option<aede_audio::dsp::multichannel::Profile>, String> {
        let Some(format) = &self.format else {
            return Ok(None);
        };
        if self.policy != Policy::Dsp {
            return Ok(None);
        }
        format
            .album_dsp
            .as_ref()
            .map(|album| album.fixed_bus(format.layout, 8))
            .transpose()
            .map(Option::flatten)
    }
    pub fn controls(&self) -> Result<(aede_audio::dsp::ToneControls, f32), String> {
        Ok(self
            .source_controls()?
            .map_or((aede_audio::dsp::ToneControls::FLAT, 0.), |p| {
                (p.tone, p.gain_db)
            }))
    }
    /// Prepare shared live source controls without changing normalization, source routes or clocks.
    pub fn live_controls(
        &self,
        next: &DspSettings,
    ) -> Result<Option<aede_audio::playback::PreparedControls>, String> {
        if self.policy != Policy::Dsp
            || self.format.is_none()
            || (self.settings.bass == next.bass
                && self.settings.treble == next.treble
                && self.settings.preamp == next.preamp)
        {
            return Ok(None);
        }
        self.settings.live_source_controls(
            next,
            self.output_rate,
            self.settings.received_gain(
                self.format.as_ref().and_then(|f| f.pcm_peak),
                self.format
                    .as_ref()
                    .and_then(|f| f.normalization_reference_lufs),
            )?,
            self.format.as_ref().and_then(|f| f.album_dsp.as_deref()),
        )
    }
    pub fn headroom(&self) -> Result<aede_audio::dsp::effects::Headroom, String> {
        let peak = self.format.as_ref().and_then(|f| f.pcm_peak);
        self.settings.headroom(self.output_rate, peak)
    }

    pub fn accept(&mut self, part: Part) -> Result<(), String> {
        if part.token != self.token {
            return Err("Attribution PCM incohérente.".into());
        }
        self.converted = self
            .converted
            .checked_add(part.frames.len() as u64)
            .ok_or("Longueur PCM invalide.")?;
        self.frames.extend(part.frames);
        self.ended |= part.complete;
        Ok(())
    }
    pub fn changes_speakers(&self, next: &Self) -> bool {
        match (&self.format, &next.format) {
            (Some(a), Some(b)) => (a.channels > 2 || b.channels > 2) && a.layout != b.layout,
            _ => false,
        }
    }
    pub fn take_raw(&mut self) -> Result<Vec<[f32; 8]>, String> {
        let format = self.format.as_ref().ok_or("Missing source format.")?;
        let mapper = aede_audio::playback::SpeakerMapper::new(format.layout, self.output_layout)?;
        let block = if self.policy == Policy::Dsp {
            format.rate.div_ceil(200).min(1024) as usize
        } else {
            1024
        };
        self.raw
            .drain(..self.raw.len().min(block))
            .map(|frame| mapper.frame(frame))
            .collect()
    }
    pub(super) fn needs_processing(&self) -> bool {
        // Keep decoded input available while limiting how much audio already
        // carries the old tone/preamp. One converted block can cross this watermark.
        let watermark = if self.policy == Policy::Dsp {
            self.output_rate.div_ceil(100) as usize
        } else {
            16384
        };
        self.format.is_some()
            && self.failure.is_none()
            && !self.sealed
            && self.frames.len() < watermark
    }
    pub fn process_own(&mut self) -> Result<(), String> {
        if !self.needs_processing() {
            return Ok(());
        }
        let mut p = self.own.take().unwrap_or_else(|| {
            Processing::with_quality(self.output_rate, self.settings.render.quality)
        });
        let mut parts = Vec::new();
        if !self.started_processing {
            let (tone, gain) = self.controls()?;
            parts.extend(p.begin_output_filtered(
                self.token,
                self.format.as_ref().ok_or("Format PCM absent.")?.rate,
                tone,
                gain,
                self.policy == Policy::Dsp && self.settings.requires_post(),
                self.album_filter()?,
            )?);
            self.started_processing = true;
        }
        if !self.raw.is_empty() {
            let raw = self.take_raw()?;
            parts.extend(p.push(&raw)?);
        }
        if self.raw.is_empty() && self.source_ended {
            parts.extend(p.end()?);
            parts.extend(p.finish()?);
            self.sealed = true;
        }
        for part in parts {
            self.accept(part)?;
        }
        self.own = Some(p);
        Ok(())
    }
    pub fn native_played(&self, consumed: u64) -> u64 {
        let heard = played(consumed, self.start, self.supplied);
        if self.ended
            && self.start.is_some_and(|start| start <= consumed)
            && heard == self.converted
        {
            return self.received;
        }
        let rate = self.format.as_ref().map_or(self.output_rate, |f| f.rate);
        let mapped = ((u128::from(heard) * u128::from(rate) / u128::from(self.output_rate))
            .min(u128::from(self.received))) as u64;
        if self.ended && heard < self.converted && mapped == self.received {
            mapped.saturating_sub(1)
        } else {
            mapped
        }
    }
    pub fn acknowledge(&self, consumed: u64) {
        self.source
            .clock
            .consumed
            .store(self.native_played(consumed), Ordering::Relaxed);
    }
    pub fn position(&self, consumed: u64, rate: u32) -> u64 {
        let Some(format) = self.format.as_ref() else {
            return 0;
        };
        let programme = self.source.clock.programme_frames.load(Ordering::Acquire);
        let programme_ms = if programme == u64::MAX {
            u64::MAX
        } else {
            programme.saturating_mul(1000) / u64::from(format.rate)
        };
        format.position.saturating_add(
            (played(consumed, self.start, self.supplied)
                .min(self.converted.saturating_sub(self.tail_frames))
                * 1000
                / u64::from(rate))
            .min(programme_ms),
        )
    }
    pub fn retire(&mut self) -> Result<bool, String> {
        match self.source.retire() {
            Err(_) if self.start.is_none() && self.supplied == 0 => Ok(true),
            result => result,
        }
    }
    pub fn finish(&mut self) -> Result<(), String> {
        match self.source.finish() {
            Err(_) if self.start.is_none() && self.supplied == 0 => Ok(()),
            result => result,
        }
    }
}

#[cfg(test)]
#[path = "voice_tests.rs"]
mod tests;
