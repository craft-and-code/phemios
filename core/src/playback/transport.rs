//! One callback owns continuous transport state and its integer quantization sequence.
pub(super) use aede_audio::transport::Reset;
pub(super) struct Transport {
    inner: aede_audio::transport::Transport,
    pub quantizer: aede_audio::dsp::TpdfQuantizer,
}
impl Transport {
    pub fn new(rate: u32, reset: std::sync::Arc<Reset>) -> Self {
        Self {
            inner: aede_audio::transport::Transport::new(rate, reset),
            quantizer: Default::default(),
        }
    }
}
impl std::ops::Deref for Transport {
    type Target = aede_audio::transport::Transport;
    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}
impl std::ops::DerefMut for Transport {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.inner
    }
}
