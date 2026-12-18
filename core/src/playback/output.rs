#[path = "output_transition.rs"]
mod transition;
use aede_audio::ring::{Consumer, Producer, RingBuffer};
use aede_audio::{device_samples::DeviceSample, dsp::QuantizationMode};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, StreamConfig, SupportedStreamConfig};
use serde_json::{Value, json};
#[cfg(target_os = "macos")]
use std::sync::atomic::AtomicU16;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering},
    },
    time::Duration,
};
pub(super) struct Signals {
    #[cfg(target_os = "macos")]
    pub airplay: crate::airplay_pcm::Route,
    pub sleep: super::sleep::SleepSignals,
    next_output: AtomicU64,
    pub volume: Arc<AtomicU64>,
    pub ramp_ms: AtomicU32,
    pub processed: AtomicBool,
    pub short_prefill: AtomicBool,
    /// Decoded reserve in output-clock frames. A completely decoded source may start short.
    pub decoded_reserve: AtomicUsize,
    callback_frames: AtomicUsize,
    admitted_capacity: AtomicUsize,
    starvation_events: AtomicU32,
    pub dop_muted: AtomicBool,
    pub paused: AtomicBool,
    pub finished: AtomicBool,
    // Intended output frames held by starvation/recovery; exclude startup, seek, pause and EOF.
    pub underrun_frames: AtomicU64,
    pub driver_xruns: AtomicU64,
    pub latency: aede_audio::latency::OutputLatency,
    pub level: AtomicU64,
    pub levels: [AtomicU64; 4],
    pub ppm_levels: [AtomicU64; 2],
    pub spectrum: [AtomicU64; 24],
}
impl Default for Signals {
    fn default() -> Self {
        Self::with_volume(Arc::new(AtomicU64::new(0.5_f64.to_bits())))
    }
}
impl Signals {
    pub(super) fn with_volume(volume: Arc<AtomicU64>) -> Self {
        Self {
            #[cfg(target_os = "macos")]
            airplay: Default::default(),
            sleep: Default::default(),
            next_output: AtomicU64::new(1),
            processed: AtomicBool::new(false),
            short_prefill: AtomicBool::new(false),
            decoded_reserve: AtomicUsize::new(0),
            callback_frames: AtomicUsize::new(0),
            admitted_capacity: AtomicUsize::new(usize::MAX),
            starvation_events: AtomicU32::new(0),
            volume,
            ramp_ms: AtomicU32::new(5),
            dop_muted: AtomicBool::new(false),
            paused: AtomicBool::new(true),
            finished: AtomicBool::new(false),
            underrun_frames: AtomicU64::new(0),
            driver_xruns: AtomicU64::new(0),
            latency: Default::default(),
            level: AtomicU64::new(0_f64.to_bits()),
            levels: std::array::from_fn(|_| AtomicU64::new(0_f64.to_bits())),
            ppm_levels: std::array::from_fn(|_| AtomicU64::new(0_f64.to_bits())),
            spectrum: std::array::from_fn(|_| AtomicU64::new(0_f64.to_bits())),
        }
    }

    /// Upstream PCM already includes gain; exact-grid preservation is independent of DSP intent.
    fn processed_pcm(&self) {
        self.processed.store(true, Ordering::Release);
    }
}
pub(super) struct Output {
    pub diagnostic_revision: u64,
    pub channels: usize,
    pub sample_bits: u16,
    sample_format: Option<SampleFormat>,
    capacity_frames: usize,
    render_ahead: usize,
    preparation_frames: usize,
    pub rate: u32,
    pub producer: Producer<[f64; 8]>,
    pub consumed: Arc<AtomicU64>,
    pub failed: Arc<AtomicBool>,
    reset: Arc<super::transport::Reset>,
    signals: Arc<Signals>,
    quiescence: Arc<transition::Quiescence>,
    eof_silence: Duration,
    frozen: std::cell::Cell<bool>,
    _stream: Backend,
    #[cfg(target_os = "macos")]
    airplay_mask: Option<Arc<AtomicU32>>,
    #[cfg(target_os = "macos")]
    airplay_bits: Option<Arc<AtomicU16>>,
}
fn record_error(failed: &AtomicBool, kind: cpal::ErrorKind) {
    // CPAL has already rerouted this live stream; continue supplying its PCM.
    // https://github.com/RustAudio/cpal/blob/v0.18.1/src/error.rs#L15-L17
    if !aede_audio::device_events::recoverable(kind) {
        failed.store(true, Ordering::Relaxed);
    }
}
#[derive(Clone, Copy)]
struct PcmRequirements {
    channels: u16,
    minimum_bits: u16,
    stereo_downmix: bool,
}
fn select(
    id: &str,
    requested_rate: Option<u32>,
    required_rate: bool,
    requirements: PcmRequirements,
) -> Result<(Device, SupportedStreamConfig), String> {
    let PcmRequirements {
        channels: source_channels,
        minimum_bits,
        stereo_downmix,
    } = requirements;
    let host = cpal::default_host();
    let device = if id.is_empty() {
        host.default_output_device()
    } else {
        host.output_devices()
            .map_err(|_| "Sorties audio indisponibles.")?
            .find(|device| device.id().is_ok_and(|value| value.to_string() == id))
    }
    .ok_or("Sortie audio indisponible ou déconnectée.")?;
    let config = if minimum_bits == 0 {
        aede_audio::device_events::pcm_configuration_for_source(
            &device,
            source_channels,
            requested_rate,
            required_rate,
        )
    } else if stereo_downmix {
        aede_audio::device_events::pcm_configuration_adapting_source(
            &device,
            source_channels,
            requested_rate,
            required_rate,
            minimum_bits,
        )
    } else {
        aede_audio::device_events::pcm_configuration_preserving_source(
            &device,
            source_channels,
            requested_rate,
            required_rate,
            minimum_bits,
        )
    }?;
    Ok((device, config))
}
#[cfg(test)]
fn choose_clock(
    default: SupportedStreamConfig,
    original: Option<SupportedStreamConfig>,
    required: bool,
) -> Result<SupportedStreamConfig, String> {
    aede_audio::device_events::choose_pcm_clock(default, original, required)
}
pub(super) fn devices() -> Result<Value, String> {
    let host = cpal::default_host();
    let default = host
        .default_output_device()
        .and_then(|d| d.id().ok())
        .map(|id| id.to_string());
    let mut rows = Vec::new();
    for device in host
        .output_devices()
        .map_err(|_| "Sorties audio indisponibles.")?
    {
        if rows.len() >= 64 {
            return Err("Trop de sorties audio annoncées.".into());
        }
        let id = device
            .id()
            .map_err(|_| "Identité de sortie audio indisponible.")?
            .to_string();
        rows.push(json!({"id":id,"name":device.description().map_err(|_|"Description audio indisponible.")?.name(),"default":default.as_ref()==Some(&id)}));
    }
    Ok(Value::Array(rows))
}
fn render<T: DeviceSample>(
    output: &mut [T],
    channels: usize,
    ring: &mut Consumer<[f64; 8]>,
    signals: &Signals,
    consumed: &AtomicU64,
    spectrum: &mut super::spectrum::Spectrum,
    transport: &mut super::transport::Transport,
) -> transition::Rendered {
    let mut rendered = transition::Rendered {
        audio: false,
        silent_tail: false,
    };
    let processed = signals.processed.load(Ordering::Acquire);
    // Exact device-grid words need no rounding, even when the DSP is enabled.
    // PreserveExact still dithers samples that actually require quantization.
    transport
        .quantizer
        .set_mode(QuantizationMode::PreserveExact);
    let volume = f64::from_bits(signals.volume.load(Ordering::Relaxed));
    let pilot_pending = transport
        .clock_pilot
        .as_ref()
        .is_some_and(|pilot| pilot.pending());
    let pilot_enabled = pilot_pending && volume > 0.;
    // A mute request must also silence DSP frames queued at the previous gain.
    let gain = if processed && volume > 0. { 1. } else { volume };
    let sleep_now = signals.sleep.now();
    let mut frames = 0;
    let mut missing = 0;
    let finished = signals.finished.load(Ordering::Acquire);
    let block = output.len() / channels;
    if block > signals.callback_frames.load(Ordering::Relaxed) {
        signals.callback_frames.store(block, Ordering::Relaxed);
    }
    let queued = ring.slots();
    // Upstream PCM can satisfy the network reserve but can never be played by the callback.
    // Wait for a complete device block before admitting that reserve on startup or recovery.
    let available = if processed {
        if queued
            >= block
                .min(ring.buffer().capacity())
                .min(signals.admitted_capacity.load(Ordering::Relaxed))
        {
            queued.saturating_add(signals.decoded_reserve.load(Ordering::Acquire))
        } else {
            0
        }
    } else {
        queued
    };
    let settling = transport.clock_silence_frames != 0 || pilot_enabled;
    transport.clock_silence_frames = transport.clock_silence_frames.saturating_sub(block);
    let ready = !settling
        && transport.ready(
            available,
            finished || signals.short_prefill.load(Ordering::Acquire),
        );
    let rebuffering = !settling && transport.rebuffering();
    let mut squares = [0_f64; 2];
    let mut peaks = [0_f64; 2];
    let mut output_squares = 0_f64;
    for target in output.chunks_exact_mut(channels) {
        let paused = signals.paused.load(Ordering::Relaxed);
        // The interruption fades real, already queued PCM. Once the fade
        // reaches zero, the callback stops consuming and the cursor is held.
        let take_pcm = if paused {
            !settling && transport.wants_stop_frame()
        } else {
            ready
        };
        let input = if !take_pcm {
            if !paused && !finished && rebuffering && !signals.finished.load(Ordering::Acquire) {
                missing += 1;
            }
            None
        } else {
            match ring.pop() {
                Ok(frame) => {
                    frames += 1;
                    spectrum.push([frame[0], frame[1]]);
                    Some(frame)
                }
                Err(_) => {
                    if !paused && !finished && !signals.finished.load(Ordering::Acquire) {
                        transport.starved();
                        missing += 1;
                    }
                    None
                }
            }
        };
        let sample = input.unwrap_or([0.; 8]);
        transport.ppm.push([sample[0], sample[1]]);
        let mut audible = transport.sample(input, paused);
        let factor = if input.is_none() && signals.sleep.wake_pending() {
            0.
        } else {
            transport.sleep.factor(&signals.sleep, sleep_now)
        };
        for sample in &mut audible {
            *sample *= factor;
        }
        let gain = if pilot_pending && let Some(pilot) = &mut transport.clock_pilot {
            let frame = pilot
                .frame(pilot_enabled && !paused && !signals.sleep.active.load(Ordering::Acquire));
            if pilot_enabled {
                audible[..2].copy_from_slice(&frame);
                1.
            } else {
                gain
            }
        } else {
            gain
        };
        // Measure only PCM actually taken from the ring, before the local volume gain.
        // Stereo RMS/peak pairs do not pretend to be frequency-spectrum bands.
        for channel in 0..2 {
            let magnitude = sample[channel].abs().min(1.);
            squares[channel] += magnitude.powi(2);
            peaks[channel] = peaks[channel].max(magnitude);
        }
        if channels == 1 {
            let value = (audible[0] + audible[1]) * 0.5 * gain;
            output_squares += value.powi(2);
            rendered.silent_tail = value == 0.;
            rendered.audio |= !rendered.silent_tail;
            target[0] = T::from_pcm(value, &mut transport.quantizer);
        } else {
            for (target, sample) in target.iter_mut().zip(&audible[..channels]) {
                let value = *sample * gain;
                output_squares += value.powi(2);
                *target = T::from_pcm(value, &mut transport.quantizer);
            }
            rendered.silent_tail = audible[..channels].iter().all(|value| value * gain == 0.);
            rendered.audio |= !rendered.silent_tail;
        }
    }
    // A zero crossing inside a fade does not confirm that native output may stop.
    rendered.silent_tail &= transport.pause_fade_complete();
    if pilot_pending && let Some(pilot) = &transport.clock_pilot {
        pilot.acknowledge_if_complete();
    }
    // Publish this block before acknowledging a reset: no old-epoch frame may
    // be added after the worker sees the reset's release acknowledgement.
    consumed.fetch_add(frames, Ordering::Relaxed);
    signals
        .underrun_frames
        .fetch_add(missing, Ordering::Relaxed);
    if missing > 0 && !rebuffering {
        signals.starvation_events.fetch_add(1, Ordering::Relaxed);
    }
    if transport.flush(ring, consumed) {
        let _ = spectrum.finish();
        let _ = spectrum.finish();
        transport.ppm.reset();
    }
    for (target, value) in signals.spectrum.iter().zip(spectrum.finish()) {
        target.store(value.to_bits(), Ordering::Relaxed);
    }
    for (target, value) in signals.ppm_levels.iter().zip(transport.ppm.levels()) {
        target.store(value.to_bits(), Ordering::Relaxed);
    }
    let count = (output.len() / channels) as f64;
    let rms = |channel: usize| {
        if count == 0. {
            0.
        } else {
            (squares[channel] / count).sqrt()
        }
    };
    for (target, value) in signals
        .levels
        .iter()
        .zip([rms(0), peaks[0], rms(1), peaks[1]])
    {
        target.store(value.to_bits(), Ordering::Relaxed);
    }
    let count = (output.len() / channels * channels) as f64;
    let rms = if count == 0. {
        0.
    } else {
        (output_squares / count).sqrt()
    };
    signals
        .level
        .store((rms * 4.).min(1.).to_bits(), Ordering::Relaxed);
    rendered
}
fn segment_transport(
    rate: u32,
    reset: Arc<super::transport::Reset>,
    ramp_ms: u32,
) -> Result<super::transport::Transport, String> {
    let mut transport = super::transport::Transport::with_ramp_ms(rate, reset, ramp_ms)?;
    transport.fade_in();
    Ok(transport)
}
enum Backend {
    Device(cpal::Stream),
    #[cfg(target_os = "macos")]
    AirPlay(airplay_backend::Stream),
}
impl Backend {
    fn pause(&self) -> Result<(), String> {
        match self {
            Self::Device(stream) => stream
                .pause()
                .map_err(|_| "Impossible de suspendre la sortie audio.".into()),
            #[cfg(target_os = "macos")]
            Self::AirPlay(stream) => stream.pause(),
        }
    }
}
impl Output {
    pub fn chain_endpoint(&self) -> super::chain::Endpoint {
        let health = self.health();
        #[cfg(target_os = "macos")]
        let bits = self
            .airplay_bits
            .as_ref()
            .map_or(self.sample_bits, |b| b.load(Ordering::Acquire));
        #[cfg(not(target_os = "macos"))]
        let bits = self.sample_bits;
        #[cfg(target_os = "macos")]
        let channels = self
            .airplay_mask
            .as_ref()
            .map(|m| m.load(Ordering::Acquire))
            .filter(|m| *m != 0)
            .map_or(self.channels, |m| m.count_ones() as usize);
        #[cfg(not(target_os = "macos"))]
        let channels = self.channels;
        super::chain::Endpoint {
            revision: self.diagnostic_revision,
            rate: self.rate,
            channels,
            bits,
            sample_format: self.sample_format,
            kind: match &self._stream {
                Backend::Device(_) => "device",
                #[cfg(target_os = "macos")]
                Backend::AirPlay(_) => "tv",
            },
            consumed: self.consumed.load(Ordering::Acquire),
            health: aede_audio::integrity::evidence_json(None, None, Some(health))["output"]
                .clone(),
        }
    }
    /// Admit actual source speaker positions before publishing a provisional stereo output.
    #[cfg(all(test, target_os = "macos"))]
    pub fn admit_presentation(&self, layout: aede_audio::dsp::ChannelLayout) -> Result<(), String> {
        self.admit_presentation_precision(layout, None)
    }
    pub fn admit_presentation_precision(
        &self,
        layout: aede_audio::dsp::ChannelLayout,
        source_bits: Option<u16>,
    ) -> Result<(), String> {
        #[cfg(target_os = "macos")]
        if let Some(mask) = &self.airplay_mask {
            if usize::from(layout.channels()) != self.channels
                && !(layout == aede_audio::dsp::ChannelLayout::MONO && self.channels == 2)
            {
                return Err("Le partage TV refuse une modification implicite des canaux.".into());
            }
            let destination = crate::airplay_pcm::current(&self.signals.airplay)
                .ok_or("Destination TV retirée.")?;
            let positions = layout.mask().ok_or("Positions des canaux TV inconnues.")?;
            let prior = mask.load(Ordering::Acquire);
            if prior != 0 && prior != positions {
                return Err("La disposition des canaux a changé. Relancez le partage TV.".into());
            }
            if let Some(bits) = &self.airplay_bits {
                let requested = destination.target.bits(source_bits);
                if prior != 0 && requested > bits.load(Ordering::Acquire) {
                    return Err(
                        "La précision de la source a changé. Relancez le partage TV.".into(),
                    );
                }
                if prior == 0 {
                    let held = destination.format()?;
                    if destination.target != crate::airplay_pcm::Target::AirPlay
                        && held.is_some_and(|held| {
                            held.rate != self.rate
                                || held.mask != positions
                                || held.bits < requested
                        })
                    {
                        return Err("Le format PCM a changé. Relancez le partage TV pour conserver sa fréquence, sa précision et ses canaux.".into());
                    }
                    // Reopening a narrower source retains the already running lossless carrier.
                    bits.store(held.map_or(requested, |held| held.bits), Ordering::Release);
                }
            }
            mask.store(
                layout.mask().ok_or("Positions des canaux TV inconnues.")?,
                Ordering::Release,
            );
        }
        let _ = (layout, source_bits);
        Ok(())
    }

    /// A source-format boundary opens another native AirPlay rendition, never an implicit conversion.
    pub(super) fn presentation_boundary(
        &self,
        rate: u32,
        layout: aede_audio::dsp::ChannelLayout,
        explicit_rate: Option<u32>,
    ) -> bool {
        #[cfg(target_os = "macos")]
        if let Some(mask) = &self.airplay_mask {
            return crate::airplay_pcm::current(&self.signals.airplay).is_some_and(|destination| {
                destination.target == crate::airplay_pcm::Target::AirPlay
            }) && (explicit_rate.unwrap_or(rate) != self.rate
                || layout.mask() != Some(mask.load(Ordering::Acquire)));
        }
        let _ = (rate, layout, explicit_rate);
        false
    }

    /// A next voice cannot silently change the source format inside a live native HLS rendition.
    pub fn validate_presentation_source(
        &self,
        rate: u32,
        layout: aede_audio::dsp::ChannelLayout,
        explicit_rate: Option<u32>,
        precision: Option<&Value>,
    ) -> Result<(), String> {
        #[cfg(target_os = "macos")]
        if let Some(mask) = &self.airplay_mask {
            let carrier_bits = self
                .airplay_bits
                .as_ref()
                .map_or(32, |b| b.load(Ordering::Acquire));
            let source_bits = precision
                .and_then(|p| p["bit_depth"].as_u64())
                .unwrap_or(32);
            if precision.is_some_and(|p| {
                p["floating"] == true || (p["lossless"] == true && p["bit_depth"].is_null())
            }) || source_bits > u64::from(carrier_bits)
            {
                return Err("Ce flux TV entier ne conserve pas la précision flottante ou supérieure à son format de sortie. Aucun arrondi implicite n’a été appliqué.".into());
            }
            if explicit_rate.unwrap_or(rate) != self.rate
                || layout.mask() != Some(mask.load(Ordering::Acquire))
            {
                return Err("Le format de la piste a changé. Relancez le partage TV pour conserver sa fréquence et ses canaux d’origine.".into());
            }
        }
        let _ = (rate, layout, explicit_rate, precision);
        Ok(())
    }
    pub fn processed_pcm(&self) {
        self.signals.processed_pcm();
    }
    pub(super) fn finish(&self) {
        self.signals.finished.store(true, Ordering::Release);
    }

    /// Request a callback-owned flush after the captured PCM stop ramp; return only previously consumed PCM.
    pub fn reset(&self) -> Result<u64, String> {
        let ticket = self.reset.requested.fetch_add(1, Ordering::Release) + 1;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(1);
        while self.reset.applied.load(Ordering::Acquire) != ticket {
            if self.failed.load(Ordering::Relaxed) || std::time::Instant::now() >= deadline {
                return Err("La sortie audio ne confirme pas le déplacement.".into());
            }
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        Ok(self.reset.consumed.load(Ordering::Relaxed))
    }
    pub fn freeze(&self) -> Result<(), String> {
        self.freeze_after(Duration::ZERO)
    }

    pub(super) fn freeze_at_eof(&self) -> Result<(), String> {
        self.freeze_after(self.eof_silence)
    }

    fn freeze_after(&self, terminal_silence: Duration) -> Result<(), String> {
        if self.frozen.get() {
            return Ok(());
        }
        self.quiescence.request();
        self.signals.paused.store(true, Ordering::Release);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(1);
        transition::suspend(
            || {
                if self.failed.load(Ordering::Acquire) {
                    return Err("La sortie audio a été interrompue.".into());
                }
                if self
                    .quiescence
                    .ready_after(self.quiescence.elapsed(), terminal_silence)
                {
                    return Ok(true);
                }
                if std::time::Instant::now() >= deadline {
                    return Err("La sortie audio ne confirme pas la rampe d’arrêt.".into());
                }
                Ok(false)
            },
            || std::thread::sleep(std::time::Duration::from_millis(1)),
            || self._stream.pause(),
        )?;
        self.frozen.set(true);
        Ok(())
    }
    pub fn open_preferred(
        id: &str,
        signals: Arc<Signals>,
        rate: Option<u32>,
    ) -> Result<Self, String> {
        Self::open_rate(
            id,
            signals,
            rate,
            false,
            &Default::default(),
            false,
            PcmRequirements {
                channels: 2,
                minimum_bits: 0,
                stereo_downmix: false,
            },
        )
    }
    pub fn open_cd(
        id: &str,
        signals: Arc<Signals>,
        render: aede_audio::playback::RenderSettings,
    ) -> Result<Self, String> {
        let output = Self::open_rate(
            id,
            signals,
            Some(phemios_cd::SAMPLE_RATE),
            true,
            &render,
            true,
            PcmRequirements {
                channels: 2,
                minimum_bits: 16,
                stereo_downmix: false,
            },
        )?;
        if output.channels < 2 || output.sample_bits < 16 {
            return Err("La sortie ne conserve pas le PCM stéréo 16 bits du CD.".into());
        }
        Ok(output)
    }
    pub fn open_profile(
        id: &str,
        signals: Arc<Signals>,
        preferred: Option<u32>,
        render: aede_audio::playback::RenderSettings,
        live_dsp: bool,
    ) -> Result<Self, String> {
        render.validate()?;
        Self::open_rate(
            id,
            signals,
            render.output_rate.or(preferred),
            render.output_rate.is_some(),
            &render,
            live_dsp,
            PcmRequirements {
                channels: 2,
                minimum_bits: 0,
                stereo_downmix: false,
            },
        )
    }
    pub fn open_speakers(
        id: &str,
        signals: Arc<Signals>,
        preferred: Option<u32>,
        render: aede_audio::playback::RenderSettings,
        channels: u16,
        live_dsp: bool,
        minimum_bits: u16,
        stereo_downmix: bool,
    ) -> Result<Self, String> {
        render.validate()?;
        Self::open_rate(
            id,
            signals,
            render.output_rate.or(preferred),
            render.output_rate.is_some(),
            &render,
            live_dsp,
            PcmRequirements {
                channels,
                minimum_bits,
                stereo_downmix,
            },
        )
    }
    fn open_rate(
        id: &str,
        signals: Arc<Signals>,
        rate: Option<u32>,
        required_rate: bool,
        settings: &aede_audio::playback::RenderSettings,
        live_dsp: bool,
        requirements: PcmRequirements,
    ) -> Result<Self, String> {
        let source_channels = requirements.channels;
        signals.processed.store(false, Ordering::Release);
        signals.short_prefill.store(false, Ordering::Release);
        signals.finished.store(false, Ordering::Release);
        signals.underrun_frames.store(0, Ordering::Relaxed);
        signals.driver_xruns.store(0, Ordering::Relaxed);
        signals.latency.clear();
        signals.decoded_reserve.store(0, Ordering::Release);
        signals.callback_frames.store(0, Ordering::Relaxed);
        signals.starvation_events.store(0, Ordering::Relaxed);
        signals.level.store(0_f64.to_bits(), Ordering::Relaxed);
        for level in signals.levels.iter().chain(&signals.ppm_levels) {
            level.store(0_f64.to_bits(), Ordering::Relaxed);
        }
        for level in &signals.spectrum {
            level.store(0_f64.to_bits(), Ordering::Relaxed);
        }
        #[cfg(target_os = "macos")]
        if let Some(destination) = crate::airplay_pcm::current(&signals.airplay) {
            return airplay_backend::open(
                destination,
                signals,
                rate,
                settings,
                source_channels,
                live_dsp,
                requirements.minimum_bits,
            );
        }
        let (device, supported) = select(id, rate, required_rate, requirements)?;
        let rate = supported.sample_rate();
        let format = supported.sample_format();
        let settling = aede_audio::device_events::prepare_pcm_clock_with_warmup(&device, rate)
            .map_err(|error| {
                format!("Impossible de confirmer la fréquence de sortie audio : {error}")
            })?;
        let eof_silence = aede_audio::device_events::pcm_eof_silence(&device, rate);
        let config: StreamConfig = supported.into();
        let channels = usize::from(config.channels);
        let capacity_frames = settings.buffer_frames(rate)?;
        let preparation_frames = if live_dsp {
            let processed_channels = if source_channels <= 2 {
                2
            } else {
                channels.max(2)
            };
            filter_preparation_frames(rate, processed_channels, settings.transport_window_ms())
        } else {
            0
        };
        // The callback's ring cannot be resized while running. Only a heavy live filter
        // transition may fill the extra slots, independently of the user's network reserve.
        let (producer, mut ring) = RingBuffer::new(capacity_frames.max(preparation_frames));
        signals
            .admitted_capacity
            .store(capacity_frames, Ordering::Relaxed);
        let consumed = Arc::new(AtomicU64::new(0));
        let failed = Arc::new(AtomicBool::new(false));
        let mut spectrum = super::spectrum::Spectrum::new(rate);
        let reset = Arc::new(super::transport::Reset::default());
        let mut transport =
            segment_transport(rate, reset.clone(), signals.ramp_ms.load(Ordering::Acquire))?
                .with_reserve_frames(settings.prefill_frames(rate)?)?;
        // A newly switched clock runs its warmup while the worker prepares PCM
        // and handles transport controls. The callback holds programme frames.
        transport.warm_clock(rate, settling);
        let quiescence = Arc::new(transition::Quiescence::default());
        let callback_quiet = quiescence.clone();
        let control_signals = signals.clone();
        let count = consumed.clone();
        let failure = failed.clone();
        let error_signals = signals.clone();
        macro_rules! build {
            ($sample:ty) => {
                device.build_output_stream(
                    config,
                    move |data: &mut [$sample], info| {
                        let at = callback_quiet.elapsed();
                        let rendered = render(
                            data,
                            channels,
                            &mut ring,
                            &signals,
                            &count,
                            &mut spectrum,
                            &mut transport,
                        );
                        let timestamp = info.timestamp();
                        signals.latency.observe(
                            timestamp.playback.duration_since(timestamp.callback),
                            data.len() / channels,
                        );
                        callback_quiet.observe(
                            at,
                            rendered,
                            signals.paused.load(Ordering::Acquire),
                            timestamp.playback.duration_since(timestamp.callback),
                            std::time::Duration::from_secs_f64(
                                (data.len() / channels) as f64 / f64::from(rate),
                            ),
                        );
                    },
                    move |error| {
                        error_signals.latency.clear();
                        if error.kind() == cpal::ErrorKind::Xrun {
                            error_signals.driver_xruns.fetch_add(1, Ordering::Relaxed);
                        }
                        record_error(&failure, error.kind());
                    },
                    None,
                )
            };
        }
        let stream = match format {
            SampleFormat::F32 => build!(f32),
            SampleFormat::F64 => build!(f64),
            SampleFormat::I8 => build!(i8),
            SampleFormat::I16 => build!(i16),
            SampleFormat::I24 => build!(cpal::I24),
            SampleFormat::I32 => build!(i32),
            SampleFormat::I64 => build!(i64),
            SampleFormat::U8 => build!(u8),
            SampleFormat::U16 => build!(u16),
            SampleFormat::U24 => build!(cpal::U24),
            SampleFormat::U32 => build!(u32),
            SampleFormat::U64 => build!(u64),
            _ => return Err("Format de sortie audio non pris en charge.".into()),
        }
        .map_err(|_| "Impossible d’ouvrir la sortie audio.")?;
        stream
            .play()
            .map_err(|_| "Impossible de démarrer la sortie audio.")?;
        Ok(Self {
            diagnostic_revision: control_signals.next_output.fetch_add(1, Ordering::Relaxed),
            sample_bits: aede_audio::device_events::pcm_precision_bits(format),
            sample_format: Some(format),
            channels: usize::from(config.channels),
            capacity_frames,
            render_ahead: capacity_frames,
            preparation_frames,
            rate,
            producer,
            consumed,
            failed,
            reset,
            signals: control_signals,
            quiescence,
            eof_silence,
            frozen: std::cell::Cell::new(false),
            _stream: Backend::Device(stream),
            #[cfg(target_os = "macos")]
            airplay_mask: None,
            #[cfg(target_os = "macos")]
            airplay_bits: None,
        })
    }
}
#[cfg(test)]
#[path = "output_tests.rs"]
mod tests;

fn adaptive_lead(initial: usize, capacity: usize, starvations: u32) -> usize {
    // Seven doublings cover the supported 40–4000 ms interval.
    initial
        .saturating_mul(1 << starvations.min(7))
        .min(capacity)
}

fn filter_preparation_frames(rate: u32, channels: usize, transport_window_ms: u32) -> usize {
    // IR preparation warms one stereo history per pair. Leave space in the remote
    // unacknowledged window for packets, lookahead and playback acknowledgement.
    let work_ms = (300 * channels.div_ceil(2) as u32).min(transport_window_ms * 9 / 10);
    (u64::from(rate) * u64::from(work_ms)).div_ceil(1000) as usize
}

fn filter_preparation_target(initial: usize, capacity: usize, heavy: Option<usize>) -> usize {
    // Ordinary edits also replay past PCM. Hold twice the starting render lead
    // only during preparation, within the already allocated ordinary capacity.
    heavy.unwrap_or_else(|| adaptive_lead(initial, capacity, 1))
}

impl Output {
    /// Return whether enough final PCM is queued to start the pending preparation.
    pub fn update_live_lead(&mut self, long_filters: bool, preparing: bool) -> bool {
        let initial = aede_audio::playback::RenderSettings::live_output_frames(
            self.rate,
            self.capacity_frames,
            self.signals.callback_frames.load(Ordering::Relaxed),
        );
        let ordinary = if long_filters {
            self.capacity_frames
        } else {
            adaptive_lead(
                initial,
                self.capacity_frames,
                self.signals.starvation_events.load(Ordering::Relaxed),
            )
        };
        let preparation = filter_preparation_target(
            initial,
            self.capacity_frames,
            long_filters.then_some(self.preparation_frames),
        );
        self.render_ahead = if preparing {
            ordinary.max(preparation)
        } else {
            ordinary
        };
        !preparing || self.queued_frames() >= preparation
    }
    fn queued_frames(&self) -> usize {
        self.producer.buffer().capacity() - self.producer.slots()
    }
    pub fn render_slots(&self) -> usize {
        self.render_ahead.saturating_sub(self.queued_frames())
    }
    pub fn health(&self) -> aede_audio::integrity::OutputHealth {
        let queued_frames = self.queued_frames();
        aede_audio::integrity::OutputHealth {
            device_latency: self.signals.latency.snapshot(),
            sample_rate: self.rate,
            capacity_frames: if queued_frames > self.capacity_frames
                || self.render_ahead > self.capacity_frames
            {
                self.producer.buffer().capacity()
            } else {
                self.capacity_frames
            },
            queued_frames,
            underrun_frames: self.signals.underrun_frames.load(Ordering::Acquire),
            driver_xruns: self.signals.driver_xruns.load(Ordering::Acquire),
        }
    }
}

#[cfg(target_os = "macos")]
#[path = "airplay_output.rs"]
mod airplay_backend;
