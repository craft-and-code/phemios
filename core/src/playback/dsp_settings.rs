//! Existing shared DSP controls captured once for each prepared music visit.
use aede_audio::dsp::ToneControls;
use serde_json::{Value, json};
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct DspSettings {
    pub normalize: &'static str,
    pub bass: f32,
    pub treble: f32,
    pub preamp: f32,
}
impl Default for DspSettings {
    fn default() -> Self {
        Self {
            normalize: "album",
            bass: 0.,
            treble: 0.,
            preamp: 0.,
        }
    }
}
impl DspSettings {
    pub fn parse(value: &Value) -> Result<Self, String> {
        let object = value.as_object().ok_or("Réglages DSP invalides.")?;
        if object
            .keys()
            .any(|k| !["normalize", "bass", "treble", "preamp"].contains(&k.as_str()))
        {
            return Err("Réglage DSP inconnu.".into());
        }
        let normalize = match value["normalize"].as_str() {
            Some("off") => "off",
            Some("track") => "track",
            Some("album") => "album",
            _ => return Err("Normalisation invalide.".into()),
        };
        let number = |key: &str| {
            value[key]
                .as_f64()
                .filter(|v| v.is_finite() && (-12. ..=12.).contains(v))
                .map(|v| v as f32)
                .ok_or_else(|| "Gain DSP invalide.".to_string())
        };
        Ok(Self {
            normalize,
            bass: number("bass")?,
            treble: number("treble")?,
            preamp: number("preamp")?,
        })
    }
    pub fn value(self) -> Value {
        json!({"normalize":self.normalize,"bass":self.bass,"treble":self.treble,"preamp":self.preamp})
    }
    pub fn tone(self) -> Result<ToneControls, String> {
        ToneControls::new(self.bass, self.treble).map_err(|e| e.to_string())
    }
    pub fn gain(self) -> Result<f32, String> {
        Ok(self.preamp + self.tone()?.safe_preamp_db())
    }
}

#[cfg(test)]
#[path = "dsp_settings_tests.rs"]
mod tests;
