//! Shared endpoint control is separate from the software programme volume.
use super::*;
fn admit(original_active: bool, status: &str, active: &str, selected: &str) -> Result<(), String> {
    if original_active || selected.starts_with('@') {
        return Err("Le volume du périphérique est indisponible dans ce mode de lecture.".into());
    }
    if !matches!(status, "idle" | "ended" | "error") && active != selected {
        return Err("La sortie audio a changé.".into());
    }
    Ok(())
}
impl Player {
    /// The host serializes this operation with output/policy replacement. No audio callback is involved.
    pub fn device_volume(
        &self,
        selected: &str,
        expected: Option<&str>,
        scalar: Option<f32>,
    ) -> Result<Value, String> {
        let original_active = self.original_active()?;
        {
            let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            admit(original_active, state.status, &state.device, selected)?;
        }
        let snapshot = match scalar {
            Some(value) => aede_audio::device_volume::set(
                selected,
                expected.ok_or("Actualisez le volume du périphérique.")?,
                value,
            ),
            None => aede_audio::device_volume::read(selected),
        }?;
        Ok(
            json!({"device":snapshot.device,"level":snapshot.level.map(|v|json!({"scalar":v.scalar,"decibels":v.decibels}))}),
        )
    }
}
#[cfg(test)]
#[path = "device_volume_tests.rs"]
mod tests;
