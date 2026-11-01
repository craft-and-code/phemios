//! Device-frame ordinals remain unchanged while the shared processor buffers lookahead.
use super::*;
pub(super) fn prepare_post(
    settings: &super::super::dsp_settings::DspSettings,
    rate: u32,
    volume: f32,
) -> Result<Option<super::super::post_processing::Post>, String> {
    super::super::post_processing::Post::for_profile(rate, settings, volume)
}
/// Capture a source profile together with its output stage, before a later device clock is known.
pub(super) fn prepare_captured_output(
    settings: super::super::dsp_settings::DspSettings,
    policy: Policy,
    rate: u32,
    volume: f32,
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
    pub(super) fn deliver_processed(&mut self) -> Result<(), String> {
        if let Some(post) = &mut self.post {
            while self.output.producer.slots() > 0 {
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

#[cfg(test)]
#[path = "crossfade_post_tests.rs"]
mod tests;
