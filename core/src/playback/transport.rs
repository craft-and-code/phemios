//! One callback owns continuous transport state and its integer quantization sequence.
pub(super) use aede_audio::transport::Reset;
pub(super) struct Transport {
    pub sleep: super::sleep::Fade,
    pub ppm: aede_audio::dsp::TypeIiPpm,
    pub(super) clock_silence_frames: usize,
    inner: aede_audio::transport::ChannelTransport<8>,
    pub quantizer: aede_audio::dsp::OutputQuantizer,
}
impl Transport {
    pub fn with_reserve_frames(mut self, frames: usize) -> Result<Self, String> {
        self.inner = self
            .inner
            .with_reserve_frames(frames)
            .map_err(str::to_owned)?;
        Ok(self)
    }

    pub fn with_ramp_ms(rate: u32, reset: std::sync::Arc<Reset>, ms: u32) -> Result<Self, String> {
        if rate == 0 || ms > 100 {
            return Err("Durée de rampe PCM invalide.".into());
        }
        Ok(Self {
            sleep: super::sleep::Fade::new(rate)?,
            ppm: aede_audio::dsp::TypeIiPpm::new(rate),
            clock_silence_frames: 0,
            inner: aede_audio::transport::ChannelTransport::<8>::with_ramp_ms(rate, reset, ms)
                .map_err(str::to_owned)?,
            quantizer: Default::default(),
        })
    }
}
impl std::ops::Deref for Transport {
    type Target = aede_audio::transport::ChannelTransport<8>;
    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}
impl std::ops::DerefMut for Transport {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.inner
    }
}

#[cfg(test)]
#[path = "transport_test_support.rs"]
mod test_support;
