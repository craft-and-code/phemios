//! Observed renderer facts, captured with the admitted source/output rather than saved intent.
use super::Player;
use aede_audio::{dsp::PcmFormat, playback::PlaybackProfile};
use serde_json::{Value, json};
#[path = "chain_endpoint.rs"]
mod endpoint;
pub(super) use endpoint::Endpoint;
#[derive(Clone)]
pub(super) struct Observed {
    pub value: Value,
    pub at: std::time::Instant,
    pub profile: PlaybackProfile,
    pub input: PcmFormat,
    pub volume: f64,
    pub output_rate: u32,
    pub output_channels: usize,
    pub output_sample_format: Option<cpal::SampleFormat>,
    open_id: String,
    profile_revision: u64,
}
impl Observed {
    #[allow(clippy::too_many_arguments)]
    pub fn pcm(
        id: String,
        route: &'static str,
        endpoint: Endpoint,
        input: PcmFormat,
        bits: Option<u16>,
        policy: &str,
        profile: PlaybackProfile,
        volume: f64,
        diagnostics: Option<aede_audio::dsp::effects::DspDiagnostics>,
    ) -> Self {
        // Producer diagnostics own the applied/smoothed gain; the UI target may still be pending.
        let volume = diagnostics.map_or(volume, |d| d.volume);
        let mut effects = Vec::new();
        if diagnostics.is_some_and(|d| d.filter_transition_frames > 0) {
            effects.push("filter_transition");
        }
        if profile.bass != 0. || profile.treble != 0. {
            effects.push("tone");
        }
        if profile.preamp != 0.
            || diagnostics.is_some_and(|d| d.source_gain_db.is_some_and(|v| v != 0.))
        {
            effects.push("gain");
        }
        if profile.effects.equalizer.active() {
            effects.push("equalizer");
        }
        if profile.effects.impulse.is_some() {
            effects.push("convolution");
        }
        if profile.effects.crossfeed != 0. {
            effects.push("crossfeed");
        }
        if profile.effects.ceiling_db.is_some() {
            effects.push("limiter");
        }
        if profile.pre_downmix.as_ref().is_some_and(|p| p.enabled) {
            effects.push("source_channels");
        }
        if input.sample_rate() != endpoint.rate {
            effects.push("resampling");
        }
        if usize::from(input.channels()) != endpoint.channels {
            effects.push("channel_mapping");
        }
        if volume != 1. {
            effects.push("volume");
        }
        let open_id = format!("{id}/{}", endpoint.revision);
        let value = json!({"version":1,"id":format!("{open_id}/p1"),"route":route,"destination":endpoint.kind,"policy":policy,"precision":64,"effects":effects,"input":{"rate":input.sample_rate(),"channels":input.channels(),"mask":input.layout().mask(),"bits":bits},"output":{"rate":endpoint.rate,"channels":endpoint.channels,"bits":endpoint.bits,"sampleFormat":endpoint.sample_format.map(|f| f.to_string())},"health":endpoint.health,"consumedFrames":endpoint.consumed,"diagnostics":diagnostics.map(|d|aede_audio::playback::diagnostics_json(&d))});
        Self {
            value,
            at: std::time::Instant::now(),
            profile,
            input,
            volume,
            output_rate: endpoint.rate,
            output_channels: endpoint.channels,
            output_sample_format: endpoint.sample_format,
            open_id,
            profile_revision: 1,
        }
    }

    pub fn replace(slot: &mut Option<Self>, mut next: Self) {
        if let Some(previous) = slot.as_ref().filter(|p| p.open_id == next.open_id) {
            next.profile_revision = previous.profile_revision
                + u64::from(previous.profile != next.profile || previous.volume != next.volume);
        }
        next.value["id"] = json!(format!("{}/p{}", next.open_id, next.profile_revision));
        *slot = Some(next);
    }
    fn public(&self, state: &str, live: bool) -> Value {
        public(self.value.clone(), state, live)
    }
    fn fresh(&self) -> bool {
        self.at.elapsed() <= std::time::Duration::from_secs(1)
    }
}
fn public(mut value: Value, state: &str, live: bool) -> Value {
    value["state"] = json!(state);
    value["live"] = json!(live);
    if !live {
        value["health"] = Value::Null;
        value["consumedFrames"] = Value::Null;
    }
    value
}
impl Player {
    /// Renderer-owned observations only. A suppressed media lease cannot borrow the old music route.
    pub fn audio_chain(&self) -> Result<Option<Value>, String> {
        if let Some(media) = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?
            .as_ref()
        {
            let status = media.snapshot()?;
            if media.active() {
                return Ok(status
                    .chain
                    .as_ref()
                    .filter(|c| {
                        status.ready
                            && !status.suspended
                            && status.error.is_empty()
                            && c.fresh()
                            && c.open_id.starts_with(&format!(
                                "media/{}/{}/",
                                status.revision,
                                media.observed_attempt()
                            ))
                            && c.input.sample_rate() == status.input_rate
                            && c.output_rate == status.output_rate
                    })
                    .map(|c| c.public("playing", true)));
            }
        }
        let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
        Ok(
            if matches!(state.status, "playing" | "paused")
                && (state.chain_open || state.status == "paused")
            {
                state
                    .chain
                    .as_ref()
                    .filter(|c| !state.chain_open || c.fresh())
                    .map(|c| c.public(state.status, state.chain_open))
                    .or_else(|| {
                        state
                            .original_chain
                            .clone()
                            .map(|v| public(v, state.status, state.chain_open))
                    })
            } else {
                None
            },
        )
    }

    pub(super) fn benchmark_capture(&self, expected: &str) -> Result<Observed, String> {
        if self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?
            .as_ref()
            .is_some_and(|w| w.active())
        {
            return Err(
                "Mettez le média en pause et utilisez une session PCM locale pour ce banc d’essai."
                    .into(),
            );
        }
        let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
        let chain = state
            .chain
            .as_ref()
            .filter(|c| c.value["id"].as_str() == Some(expected) && state.status == "paused")
            .ok_or(
                "La lecture PCM doit rester en pause sur le profil observé pendant la mesure.",
            )?;
        Ok(chain.clone())
    }
}
#[cfg(test)]
#[path = "chain_tests.rs"]
pub(super) mod tests;

pub(super) fn due(
    state: &std::sync::Mutex<super::State>,
    id: &str,
    revision: u64,
) -> Result<bool, String> {
    let state = state.lock().map_err(|_| "État audio indisponible.")?;
    Ok(state.chain.as_ref().is_none_or(|c| {
        c.open_id != format!("{id}/{revision}")
            || c.at.elapsed() >= std::time::Duration::from_millis(250)
    }))
}

/// Floating word width is distinct from its useful significant precision.
pub(super) fn useful_bits(bits: Option<u16>, floating: bool) -> Option<u16> {
    bits.map(|b| {
        if floating {
            match b {
                32 => 24,
                64 => 53,
                other => other,
            }
        } else {
            b
        }
    })
}
