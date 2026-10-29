//! Continuous sample processing; source ownership and device ACKs stay with the player.
use aede_audio::dsp::{
    PcmFormat, ToneControls,
    session::{PcmSession, SessionBlock},
};
pub(super) struct Part {
    pub token: usize,
    pub frames: Vec<[f32; 2]>,
    pub complete: bool,
}
fn parts(block: SessionBlock<'_>) -> Vec<Part> {
    block
        .spans
        .iter()
        .map(|span| Part {
            token: span.token,
            frames: block.samples[span.samples.clone()]
                .as_chunks::<2>()
                .0
                .to_vec(),
            complete: span.complete,
        })
        .collect()
}
pub(super) struct Processing {
    rate: u32,
    session: Option<PcmSession>,
    unclipped: bool,
}
impl Processing {
    pub fn new(rate: u32) -> Self {
        Self {
            rate,
            session: None,
            unclipped: false,
        }
    }
    #[cfg(test)]
    pub fn begin(
        &mut self,
        token: usize,
        rate: u32,
        tone: ToneControls,
        gain: f32,
    ) -> Result<Vec<Part>, String> {
        self.begin_output(token, rate, tone, gain, false)
    }
    pub fn begin_output(
        &mut self,
        token: usize,
        rate: u32,
        tone: ToneControls,
        gain: f32,
        unclipped: bool,
    ) -> Result<Vec<Part>, String> {
        let format = PcmFormat::new(rate, 2).map_err(|e| e.to_string())?;
        let mut output = Vec::new();
        if self
            .session
            .as_ref()
            .is_some_and(|s| !s.compatible(format, self.rate, tone) || self.unclipped != unclipped)
        {
            output.extend(self.finish()?);
        }
        if self.session.is_none() {
            self.session = Some(
                (if unclipped {
                    PcmSession::unclipped
                } else {
                    PcmSession::new
                })(format, self.rate, tone)
                .map_err(|e| e.to_string())?,
            );
            self.unclipped = unclipped;
        }
        self.session
            .as_mut()
            .ok_or("Traitement PCM indisponible.")?
            .begin_track(token, gain)
            .map_err(|e| e.to_string())?;
        Ok(output)
    }
    pub fn push(&mut self, frames: &[[f32; 2]]) -> Result<Vec<Part>, String> {
        let samples: Vec<_> = frames.iter().flatten().copied().collect();
        self.session
            .as_mut()
            .ok_or("Traitement PCM indisponible.")?
            .push_source(&samples)
            .map(parts)
            .map_err(|e| e.to_string())
    }
    pub fn end(&mut self) -> Result<Vec<Part>, String> {
        self.session
            .as_mut()
            .ok_or("Traitement PCM indisponible.")?
            .end_track()
            .map(parts)
            .map_err(|e| e.to_string())
    }
    pub fn finish(&mut self) -> Result<Vec<Part>, String> {
        let output = self
            .session
            .as_mut()
            .map(|s| s.finish().map(parts).map_err(|e| e.to_string()))
            .transpose()?
            .unwrap_or_default();
        self.session = None;
        Ok(output)
    }
}
#[cfg(test)]
#[path = "processing_tests.rs"]
mod tests;
