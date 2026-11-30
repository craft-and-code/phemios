//! Explicit bounded synthetic profiling of an observed paused PCM session; never opens a device.
use super::{Player, chain::Observed};
use aede_audio::{
    dsp::effects::Profile,
    playback::{PlaybackSession, SourceGain},
};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
impl Player {
    /// Cancellation is exact-request scoped, including after a UI/session has been retired.
    pub fn cancel_chain_benchmark(&self, request: &str) -> Result<(), String> {
        let slot = self
            .chain_job
            .lock()
            .map_err(|_| "Mesure DSP indisponible.")?;
        if let Some((id, cancel)) = slot.as_ref().filter(|(id, _)| id == request) {
            let _ = id;
            cancel.store(true, Ordering::Release);
        }
        Ok(())
    }
    /// Profile the captured paused PCM renderer without opening or feeding an output.
    pub fn benchmark_chain(
        &self,
        id: &str,
        request: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        if request.len() != 32 || !request.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Identifiant de mesure invalide.".into());
        }
        current()?;
        let captured = self.benchmark_capture(id)?;
        let cancelled = Arc::new(AtomicBool::new(false));
        {
            let mut slot = self
                .chain_job
                .lock()
                .map_err(|_| "Mesure DSP indisponible.")?;
            if slot.is_some() {
                return Err("Une mesure DSP est déjà en cours.".into());
            }
            *slot = Some((request.into(), cancelled.clone()));
        }
        let started = Instant::now();
        let valid = || {
            current()?;
            if cancelled.load(Ordering::Acquire) || started.elapsed() > Duration::from_secs(30) {
                return Err("Mesure DSP annulée ou délai dépassé.".into());
            }
            let actual = self.benchmark_capture(id)?;
            if actual.profile != captured.profile || actual.volume != captured.volume {
                return Err("Le profil audio a changé pendant la mesure.".into());
            }
            Ok(())
        };
        let result = run(&captured, &valid);
        self.chain_job
            .lock()
            .map_err(|_| "Mesure DSP indisponible.")?
            .take();
        result
    }
}
fn run(chain: &Observed, current: &impl Fn() -> Result<(), String>) -> Result<Value, String> {
    let mut stages = Vec::new();
    let mut variants = vec![("chain", chain.profile.clone())];
    let mut source = chain.profile.clone();
    source.effects = Profile::default();
    variants.push(("source", source));
    for name in ["equalizer", "convolution", "crossfeed", "limiter"] {
        if !chain.value["effects"]
            .as_array()
            .is_some_and(|v| v.iter().any(|v| v == name))
        {
            continue;
        }
        let mut profile = aede_audio::playback::PlaybackProfile::neutral();
        match name {
            "equalizer" => profile.effects.equalizer = chain.profile.effects.equalizer.clone(),
            "convolution" => profile.effects.impulse = chain.profile.effects.impulse.clone(),
            "crossfeed" => {
                profile.effects.crossfeed = chain.profile.effects.crossfeed;
                profile.effects.crossfeed_config = chain.profile.effects.crossfeed_config;
            }
            "limiter" => profile.effects.ceiling_db = chain.profile.effects.ceiling_db,
            _ => {}
        }
        profile.render = chain.profile.render;
        variants.push((name, profile));
    }
    let channels = usize::from(chain.input.channels());
    let frames = chain.input.sample_rate() as usize / 8;
    let layout = if chain.output_channels <= 2 {
        aede_audio::dsp::ChannelLayout::STEREO
    } else if chain.output_channels == usize::from(chain.input.channels()) {
        chain.input.layout()
    } else if chain.output_channels == 8 {
        aede_audio::dsp::ChannelLayout::from_mask(0x63f).map_err(|e| e.to_string())?
    } else {
        return Err("Disposition multicanale de sortie inconnue.".into());
    };
    let mut block = vec![0.; 256 * channels];
    for (name, profile) in variants {
        current()?;
        let begin = Instant::now();
        let mut session = PlaybackSession::with_output_layout(
            chain.input,
            chain.output_rate,
            layout,
            profile,
            chain.volume,
        )?;
        session.begin_track(0, SourceGain::AlreadyApplied { peak: None })?;
        let setup = begin.elapsed().as_secs_f64() * 1000.;
        let mut total = 0_f64;
        let mut maximum = 0_f64;
        let mut produced = 0usize;
        let mut blocks = 0usize;
        let mut timings = Vec::with_capacity(frames.div_ceil(256));
        for start in (0..frames).step_by(256) {
            current()?;
            let count = (frames - start).min(256);
            for (offset, frame) in block[..count * channels]
                .chunks_exact_mut(channels)
                .enumerate()
            {
                let sample = (std::f64::consts::TAU * 997. * (start + offset) as f64
                    / f64::from(chain.input.sample_rate()))
                .sin()
                    * 0.01;
                for (channel, value) in frame.iter_mut().enumerate() {
                    *value = if channel % 2 == 0 { sample } else { -sample };
                }
            }
            let before = Instant::now();
            produced += session
                .push_source(&block[..count * channels], chain.volume)?
                .samples
                .len()
                / usize::from(session.output_format().channels());
            let ms = before.elapsed().as_secs_f64() * 1000.;
            timings.push(ms);
            total += ms;
            maximum = maximum.max(ms);
            blocks += 1;
        }
        let before = Instant::now();
        produced += session.end_track(chain.volume)?.samples.len()
            / usize::from(session.output_format().channels());
        produced += session.finish(chain.volume)?.samples.len()
            / usize::from(session.output_format().channels());
        let finish = before.elapsed().as_secs_f64() * 1000.;
        current()?;
        timings.sort_by(f64::total_cmp);
        let quantile =
            |percent: usize| timings[(timings.len() * percent).div_ceil(100).saturating_sub(1)];
        stages.push(json!({"stage":name,"setupMs":setup,"processingMs":total,"maximumBlockMs":maximum,"medianBlockMs":quantile(50),"p95BlockMs":quantile(95),"p99BlockMs":quantile(99),"finishMs":finish,"blocks":blocks,"inputFrames":frames,"outputFrames":produced,"audioMs":frames as f64*1000./f64::from(chain.input.sample_rate()),"inputBufferBytes":block.len()*8}));
    }
    let software = chain
        .output_sample_format
        .map(|format| {
            aede_audio::diagnostic_bench::run_synthetic(
                chain.input,
                &aede_audio::diagnostic_bench::Settings {
                    profile: chain.profile.clone(),
                    volume: chain.volume,
                    rate: Some(chain.output_rate),
                    layout: Some(if chain.output_channels == 1 {
                        aede_audio::dsp::ChannelLayout::MONO
                    } else {
                        layout
                    }),
                    sample_format: format,
                    quantization: aede_audio::dsp::QuantizationMode::PreserveExact,
                    maximum_frames: u64::from(chain.input.sample_rate()) + 1,
                },
                current,
            )
        })
        .transpose()?;
    Ok(
        json!({"version":1,"chainId":chain.value["id"],"scope":"synthetic_observed_profile","signal":"997hz_0.01_peak","stages":stages,"softwareChain":software}),
    )
}
#[cfg(test)]
#[path = "chain_benchmark_tests.rs"]
mod tests;
