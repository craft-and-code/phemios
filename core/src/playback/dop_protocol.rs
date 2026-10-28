//! Original-bit wire admission, separate from f32 processing and device negotiation.
use super::protocol::{milliseconds, unsigned};
use aede_audio::dop::{Format, Payload};
use serde_json::{Value, json};
pub(super) const PREFIX: &str = "@dop/";
pub(super) fn device(id: &str) -> Result<&str, String> {
    let native = id
        .strip_prefix(PREFIX)
        .ok_or("Choisissez explicitement un DAC compatible DoP.")?;
    let raw = ["coreaudio:", "wasapi:", "alsa:"]
        .into_iter()
        .find_map(|prefix| native.strip_prefix(prefix));
    if raw.is_some_and(|raw| {
        !raw.is_empty()
            && raw.len() <= 4096
            && raw.trim() == raw
            && !raw.chars().any(char::is_control)
    }) {
        Ok(native)
    } else {
        Err("Choisissez explicitement un DAC compatible DoP.".into())
    }
}
pub(super) fn start(reference: &str) -> Result<String, String> {
    if !reference
        .strip_prefix("track:")
        .is_some_and(|key| !key.is_empty())
    {
        return Err("Sélection audio invalide.".into());
    }
    let value = json!({"type":"start", "track":reference, "interactive":true, "normalize":"off", "dsd_output":"dop"}).to_string();
    if value.len() > 4096 {
        return Err("Référence audio trop longue pour Aède.".into());
    }
    Ok(value)
}
#[derive(Clone, Copy, Debug)]
pub(super) struct Header {
    pub wire: Format,
    pub epoch: u64,
    pub position_samples: u64,
    pub source_samples: u64,
}
impl Header {
    pub fn frames(self) -> u64 {
        (self.source_samples - self.position_samples).div_ceil(16)
    }
    pub fn position_ms(self) -> u64 {
        self.position_samples * 1000 / u64::from(self.wire.source_rate())
    }
    pub fn duration_ms(self) -> u64 {
        self.source_samples * 1000 / u64::from(self.wire.source_rate())
    }
    pub fn same_source(self, other: Self) -> bool {
        self.wire == other.wire && self.source_samples == other.source_samples
    }
}
pub(super) fn format(value: &Value, reference: &str) -> Result<Header, String> {
    let source_rate =
        u32::try_from(unsigned(value, "source_rate")?).map_err(|_| "Fréquence DSD invalide.")?;
    let channels =
        usize::try_from(unsigned(value, "channels")?).map_err(|_| "Canaux DSD invalides.")?;
    let wire = Format::new(source_rate, channels).map_err(|error| error.to_string())?;
    let source_samples = unsigned(value, "source_samples")?;
    let position_samples = unsigned(value, "position_samples")?;
    if value["encoding"] != "dsd16le"
        || value["track"] != reference
        || unsigned(value, "sample_rate")? != u64::from(wire.carrier_rate())
        || source_samples == 0
        || source_samples.checked_mul(1000).is_none()
        || position_samples > source_samples
        || (position_samples != source_samples && !position_samples.is_multiple_of(16))
    {
        return Err("Format DSD Aède incompatible avec DoP.".into());
    }
    let header = Header {
        wire,
        source_samples,
        position_samples,
        epoch: unsigned(value, "epoch")?,
    };
    if milliseconds(value, "position_ms", wire.carrier_rate())? != header.position_ms()
        || milliseconds(value, "duration_ms", wire.carrier_rate())? != header.duration_ms()
    {
        return Err("Durée ou position DSD Aède incohérente.".into());
    }
    Ok(header)
}
pub(super) fn payload(bytes: &[u8], channels: usize) -> Result<Vec<Payload>, String> {
    if !(1..=2).contains(&channels)
        || bytes.is_empty()
        || bytes.len() > 32768
        || !bytes.len().is_multiple_of(2 * channels)
    {
        return Err("Trame DSD Aède invalide.".into());
    }
    Ok(bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|word| Payload(u16::from_le_bytes(*word)))
        .collect())
}
#[cfg(test)]
#[path = "dop_protocol_tests.rs"]
mod tests;
