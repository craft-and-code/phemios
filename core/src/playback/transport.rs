//! One callback owns continuous transport state and its integer quantization sequence.
use aede_audio::device_events::{DuetPilot, PcmClockWarmup};
pub(super) use aede_audio::transport::Reset;
pub(super) struct Transport {
    pub sleep: super::sleep::Fade,
    pub ppm: aede_audio::dsp::TypeIiPpm,
    pub(super) clock_silence_frames: usize,
    pub(super) clock_pilot: Option<DuetClockPilot>,
    inner: aede_audio::transport::ChannelTransport<8>,
    pub quantizer: aede_audio::dsp::OutputQuantizer,
}
impl Transport {
    pub fn warm_clock(&mut self, rate: u32, warmup: PcmClockWarmup) {
        self.clock_silence_frames =
            (warmup.duration().as_millis() * u128::from(rate)).div_ceil(1000) as usize;
        self.clock_pilot = match warmup {
            PcmClockWarmup::DuetPilot { pilot, .. } => Some(DuetClockPilot::new(rate, pilot)),
            _ => None,
        };
    }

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
            clock_pilot: None,
            inner: aede_audio::transport::ChannelTransport::<8>::with_ramp_ms(rate, reset, ms)
                .map_err(str::to_owned)?,
            quantizer: Default::default(),
        })
    }
}
/// The qualified Duet 3 clock waveform. The callback advances two precomputed
/// rotations without allocating or calling trigonometric functions.
pub(super) struct DuetClockPilot {
    phase: [(f64, f64); 2],
    rotation: [(f64, f64); 2],
    level: f64,
    fade: usize,
    ticket: DuetPilot,
    duration_frames: usize,
    emitted: usize,
}

impl DuetClockPilot {
    fn new(rate: u32, ticket: DuetPilot) -> Self {
        Self {
            phase: [(0., 1.); 2],
            rotation: [21_117., 22_303_f64.min(f64::from(rate) * 0.49)]
                .map(|hz| (std::f64::consts::TAU * hz / f64::from(rate)).sin_cos()),
            level: 10_f64.powf(-65. / 20.),
            fade: (rate as usize / 25).max(1),
            duration_frames: (ticket.duration().as_millis() * u128::from(rate)).div_ceil(1000)
                as usize,
            ticket,
            emitted: 0,
        }
    }

    pub fn pending(&self) -> bool {
        self.emitted < self.duration_frames
    }

    pub fn acknowledge_if_complete(&self) {
        if !self.pending() {
            self.ticket.mark_complete();
        }
    }

    pub fn frame(&mut self, audible: bool) -> [f64; 2] {
        if !self.pending() {
            return [0.; 2];
        }
        if !audible {
            self.phase = [(0., 1.); 2];
            self.emitted = 0;
            return [0.; 2];
        }
        let edge = self
            .emitted
            .min(self.duration_frames - self.emitted - 1)
            .min(self.fade);
        let gain = self.level * edge as f64 / self.fade as f64;
        self.emitted += 1;
        std::array::from_fn(|channel| {
            let (sin, cos) = self.phase[channel];
            let (sin_step, cos_step) = self.rotation[channel];
            self.phase[channel] = (
                sin * cos_step + cos * sin_step,
                cos * cos_step - sin * sin_step,
            );
            sin * gain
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
