//! Captured DSP intent is defined and validated once by Aède.
pub(super) use aede_audio::playback::PlaybackProfile as DspSettings;
#[cfg(test)]
use serde_json::json;
#[cfg(test)]
#[path = "dsp_settings_tests.rs"]
mod tests;
