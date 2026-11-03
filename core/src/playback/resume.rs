//! Initial resume intent is validated before replacing a live native visit.
/// Bounded queue and offset captured at a previous confirmed playback clock.
#[derive(Clone)]
pub struct ResumeStart {
    pub(super) position_ms: u64,
    pub(super) order: Vec<usize>,
    pub(super) shuffled: bool,
}
impl ResumeStart {
    /// Decode bounded initial queue state before an existing output is retired.
    pub fn parse(value: serde_json::Value, total: usize, index: usize) -> Result<Self, String> {
        let invalid = || "Point de reprise audio invalide.".to_owned();
        let fields = value.as_object().ok_or_else(invalid)?;
        if fields.len() != 3 {
            return Err(invalid());
        }
        let position_ms = value["positionMs"].as_u64().ok_or_else(invalid)?;
        let shuffled = value["shuffled"].as_bool().ok_or_else(invalid)?;
        let order = value["order"]
            .as_array()
            .filter(|order| order.len() <= 4096)
            .ok_or_else(invalid)?
            .iter()
            .map(|item| {
                item.as_u64()
                    .and_then(|n| usize::try_from(n).ok())
                    .ok_or_else(invalid)
            })
            .collect::<Result<Vec<_>, _>>()?;
        let result = Self {
            position_ms,
            order,
            shuffled,
        };
        result.validate(total, index)?;
        Ok(result)
    }
    pub(super) fn validate(&self, total: usize, index: usize) -> Result<(), String> {
        if self.position_ms > 31_536_000_000
            || total == 0
            || total > 4096
            || index >= total
            || self.order.len() != total
            || self.order.iter().any(|value| *value >= total)
            || self
                .order
                .iter()
                .copied()
                .collect::<std::collections::BTreeSet<_>>()
                .len()
                != total
        {
            return Err("Point de reprise audio invalide.".into());
        }
        Ok(())
    }
}
#[cfg(test)]
#[path = "resume_tests.rs"]
mod tests;
