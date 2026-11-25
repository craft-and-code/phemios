//! Device-frame ordinals remain unchanged while the shared processor buffers lookahead.
use super::*;
pub(super) fn prepare_post(
    settings: &super::super::dsp_settings::DspSettings,
    rate: u32,
    volume: f64,
) -> Result<Option<super::super::post_processing::Post>, String> {
    super::super::post_processing::Post::for_live_profile(rate, 2, settings, volume).map(Some)
}
/// Keep observed gain tied to the accepted controls of the currently rendered source.
pub(super) fn update_live_controls(
    voice: &mut Voice,
    processing: &mut Processing,
    desired: &super::super::dsp_settings::DspSettings,
    post: Option<&mut super::super::post_processing::Post>,
    source: Option<usize>,
) -> Result<(), String> {
    let controls = if voice.policy == Policy::Dsp && !voice.started_processing {
        // Retain validated intent even before Format, without inventing source evidence.
        desired.validate()?;
        None
    } else {
        let Some(controls) = voice.live_controls(desired)? else {
            return Ok(());
        };
        let accepted = if let Some(processing) = &mut voice.own {
            processing.update_controls(voice.token, controls.tone, controls.gain_db)?
        } else if !voice.independent {
            processing.update_controls(voice.token, controls.tone, controls.gain_db)?
        } else {
            false
        };
        if !accepted {
            return Ok(());
        }
        Some(controls)
    };
    voice.settings.bass = desired.bass;
    voice.settings.treble = desired.treble;
    voice.settings.preamp = desired.preamp;
    if source == Some(voice.token)
        && let Some(post) = post
        && let Some(controls) = controls
    {
        post.observe_source_controls(Some(controls))?;
    }
    Ok(())
}
/// Admit filter changes independently from source controls and pending reopen settings.
pub(super) fn update_live_filters(
    post: &mut super::super::post_processing::Post,
    captured: &super::super::dsp_settings::DspSettings,
    desired: &super::super::dsp_settings::DspSettings,
    rate: u32,
) -> Result<(), String> {
    // Final PCM already has its filters; retain later intent for the next output opening.
    if post.is_finished() {
        return Ok(());
    }
    if let Some(profile) = captured.live_filter_profile(desired, rate)?
        && &profile.effects != post.active_profile()
    {
        post.transition_to(profile.effects)?;
    }
    Ok(())
}
/// Capture a source profile together with its output stage, before a later device clock is known.
pub(super) fn prepare_captured_output(
    settings: super::super::dsp_settings::DspSettings,
    policy: Policy,
    rate: u32,
    volume: f64,
) -> Result<
    (
        super::super::dsp_settings::DspSettings,
        Option<super::super::post_processing::Post>,
    ),
    String,
> {
    // Retain original resources: the selected speaker route may use a different clock.
    // Aède adapts the immutable IR inside the output processor.
    let post = if policy == Policy::Dsp {
        prepare_post(&settings, rate, volume)?
    } else {
        None
    };
    Ok((settings, post))
}
/// Input closes only once every final filter frame has reached the callback queue.
pub(super) fn signal_end(
    signals: &super::super::output::Signals,
    sent: u64,
    delivered: u64,
    post: Option<&super::super::post_processing::Post>,
) {
    signals.finished.store(
        delivered == sent && post.is_none_or(|p| p.buffered() == 0),
        Ordering::Release,
    );
}
impl Mixer<'_> {
    pub(super) fn captured_settings(
        &self,
    ) -> Result<super::super::dsp_settings::DspSettings, String> {
        let mut settings = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .dsp
            .clone();
        settings.render = self.current.settings.render;
        settings.legacy = self.current.settings.legacy;
        settings.effects = self
            .post
            .as_ref()
            .map(|p| p.profile().clone())
            .unwrap_or_default();
        Ok(settings)
    }
    pub(super) fn decoded_reserve(&self) -> usize {
        let current = self.current.decoded_reserve();
        if let (Some((cursor, total)), Some(next)) = (self.mixing, self.next.as_ref()) {
            return overlap_reserve(
                current,
                next.decoded_reserve(),
                total.saturating_sub(cursor),
            );
        }
        current
    }
    pub(super) fn deliver_processed(&mut self) -> Result<(), String> {
        if let Some(post) = &mut self.post {
            while self.output.render_slots() > 0 {
                let Some(frame) = post.pop() else { break };
                self.output
                    .producer
                    .push(frame)
                    .map_err(|_| "Tampon DSP indisponible.".to_string())?;
                self.delivered += 1;
                if self.delivered == 1 {
                    self.signals.paused.store(false, Ordering::Relaxed);
                }
            }
        }
        Ok(())
    }
    pub(super) fn finish_processed(&mut self) -> Result<(), String> {
        if let Some(post) = &mut self.post {
            let tail = post.finish()? as u64;
            self.current.tail_frames = self
                .current
                .tail_frames
                .checked_add(tail)
                .ok_or("Durée DSP invalide.")?;
            self.sent = self.sent.checked_add(tail).ok_or("Durée DSP invalide.")?;
            self.current.supplied = self
                .current
                .supplied
                .checked_add(tail)
                .ok_or("Durée DSP invalide.")?;
            self.current.converted = self
                .current
                .converted
                .checked_add(tail)
                .ok_or("Durée DSP invalide.")?;
        }
        Ok(())
    }
}

/// The DSP bus may be stereo even when the hardware exposes four or more outputs.
pub(super) fn needs_preparation_reserve(
    diagnostics: &aede_audio::dsp::effects::DspDiagnostics,
    impulse_requested: bool,
) -> bool {
    // An ordinary per-frame filter has a processing quantum of one.
    diagnostics.output_channels > 2
        || diagnostics.convolution_quantum_frames > 1
        || impulse_requested
}

/// While two voices overlap, only PCM available from both is ready for mixing.
fn overlap_reserve(current: usize, next: usize, remaining: u64) -> usize {
    if current as u64 >= remaining {
        next
    } else {
        current.min(next)
    }
}

#[cfg(test)]
#[path = "crossfade_post_tests.rs"]
mod tests;
