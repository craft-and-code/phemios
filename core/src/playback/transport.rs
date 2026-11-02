//! One callback owns continuous transport state and its integer quantization sequence.
pub(super) use aede_audio::transport::Reset;
pub(super) struct Transport {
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
        if ms == 5 {
            return Ok(Self::new(rate, reset));
        }
        Ok(Self {
            inner: aede_audio::transport::ChannelTransport::<8>::with_ramp_ms(rate, reset, ms)
                .map_err(str::to_owned)?,
            quantizer: Default::default(),
        })
    }

    pub fn new(rate: u32, reset: std::sync::Arc<Reset>) -> Self {
        Self {
            inner: aede_audio::transport::ChannelTransport::<8>::new(rate, reset),
            quantizer: Default::default(),
        }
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
