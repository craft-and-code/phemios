//! Device-frame ordinals remain unchanged while the shared processor buffers lookahead.
use super::*;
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
