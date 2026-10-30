//! Existing shared DSP controls captured once for each prepared music visit.
use aede_audio::dsp::{ToneControls, effects::Profile};
use serde_json::{Value, json};
#[derive(Clone, Debug, PartialEq)]
pub(super) struct DspSettings {
    pub effects: Profile,
    pub normalize: &'static str,
    pub bass: f32,
    pub treble: f32,
    pub preamp: f32,
}
impl Default for DspSettings {
    fn default() -> Self {
        Self {
            effects: Profile::default(),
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
        if object.keys().any(|k| {
            ![
                "normalize",
                "bass",
                "treble",
                "preamp",
                "true_peak",
                "ceiling_db",
                "crossfeed",
                "equalizer",
            ]
            .contains(&k.as_str())
        }) {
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
        let enabled = value
            .get("true_peak")
            .map(|v| v.as_bool().ok_or("Protection true peak invalide."))
            .transpose()?
            .unwrap_or(false);
        let ceiling = value
            .get("ceiling_db")
            .map(|v| {
                v.as_f64()
                    .filter(|n| n.is_finite() && (-24. ..=-0.1).contains(n))
                    .map(|v| v as f32)
                    .ok_or("Plafond true peak invalide.")
            })
            .transpose()?
            .unwrap_or(-1.);
        let crossfeed = value
            .get("crossfeed")
            .map(|v| {
                v.as_f64()
                    .filter(|n| n.is_finite() && (0. ..=1.).contains(n))
                    .map(|v| v as f32)
                    .ok_or("Crossfeed invalide.")
            })
            .transpose()?
            .unwrap_or(0.);
        Ok(Self {
            effects: Profile {
                ceiling_db: enabled.then_some(ceiling),
                crossfeed,
                impulse: None,
                equalizer: super::equalizer_settings::parse(value.get("equalizer"))?,
            },
            normalize,
            bass: number("bass")?,
            treble: number("treble")?,
            preamp: number("preamp")?,
        })
    }
    pub fn value(&self) -> Value {
        let mut value = json!({"normalize":self.normalize,"bass":self.bass,"treble":self.treble,"preamp":self.preamp});
        if let Some(ceiling) = self.effects.ceiling_db {
            value["true_peak"] = json!(true);
            value["ceiling_db"] = json!(ceiling);
        }
        if self.effects.crossfeed != 0. {
            value["crossfeed"] = json!(self.effects.crossfeed);
        }
        if self.effects.equalizer != Default::default() {
            value["equalizer"] = super::equalizer_settings::value(&self.effects.equalizer);
        }
        value
    }
    pub fn tone(&self) -> Result<ToneControls, String> {
        ToneControls::new(self.bass, self.treble).map_err(|e| e.to_string())
    }
    pub fn gain(&self) -> Result<f32, String> {
        Ok(self.preamp + self.tone()?.safe_preamp_db())
    }
}

#[cfg(test)]
#[path = "dsp_settings_tests.rs"]
mod tests;
