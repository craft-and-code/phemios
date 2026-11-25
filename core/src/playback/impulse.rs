//! Explicit local IR admission, separate from account-synchronized settings.
use super::*;
impl Player {
    /// Reserve before showing a native dialog; queue/source retirement invalidates the ticket.
    pub fn begin_impulse(&self) -> Result<u64, String> {
        if self.original_active()? {
            return Err("La convolution PCM est indisponible en DoP ou PCM entier.".into());
        }
        let ticket = self.next_queue.fetch_add(1, Ordering::Relaxed);
        update(&self.state, |s| s.pending_impulse = Some(ticket))?;
        Ok(ticket)
    }
    /// Read one bounded user-selected WAV/FLAC; only its decoded coefficients are retained.
    pub fn import_impulse_at(
        &self,
        path: &std::path::Path,
        ticket: u64,
    ) -> Result<serde_json::Value, String> {
        let impulse = aede_audio::decode::impulse::read(path).map_err(|e| e.to_string())?;
        {
            let mut state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            if state.pending_impulse != Some(ticket) {
                return Err("Sélection de réponse impulsionnelle annulée.".into());
            }
            if let Some(observation) = state.diagnostics {
                let mut profile = state.dsp.clone();
                profile.effects.impulse = Some(impulse.clone());
                profile
                    .effects
                    .filter_bound(observation.sample_rate)
                    .map_err(|e| e.to_string())?;
            }
            state.impulse_name = path
                .file_name()
                .and_then(|name| name.to_str())
                .filter(|name| name.len() <= 255 && !name.chars().any(char::is_control))
                .map(str::to_owned);
            state.pending_impulse = None;
            state.dsp.effects.impulse = Some(impulse);
            state.invalidate_dsp();
        }
        self.snapshot()
    }
}

#[cfg(test)]
#[path = "impulse_tests.rs"]
mod tests;
