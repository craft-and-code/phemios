//! Epoch-local stream comparisons; hashing runs on the socket worker, never the device callback.
use super::{crossfade_source::Clock, protocol};
use aede_audio::integrity::{TransportDigest, Verdict, transport_f64_json};
use serde_json::Value;
#[derive(Default)]
pub(super) struct Evidence {
    pub source: Option<Value>,
    pub transport: Option<Value>,
}
pub(super) struct Verifier {
    digest: Option<TransportDigest>,
}
impl Verifier {
    pub fn new(format: &protocol::Format, clock: &Clock) -> Result<Self, String> {
        let digest = if format.sha256 {
            Some(TransportDigest::new(format.epoch, format.channels * 8)?)
        } else {
            None
        };
        let this = Self { digest };
        this.publish(clock, Verdict::Pending, None)?;
        Ok(this)
    }
    fn publish(
        &self,
        clock: &Clock,
        status: Verdict,
        expected: Option<&str>,
    ) -> Result<(), String> {
        clock
            .evidence
            .lock()
            .map_err(|_| "Playback evidence unavailable.")?
            .transport = self
            .digest
            .as_ref()
            .map(|d| transport_f64_json(d, status, expected));
        Ok(())
    }
    pub fn push(&mut self, clock: &Clock, epoch: u64, bytes: &[u8]) -> Result<(), String> {
        if let Some(d) = &mut self.digest {
            d.push(epoch, bytes)?;
        }
        self.publish(clock, Verdict::Pending, None)
    }
    pub fn finish(
        &self,
        value: &Value,
        clock: &Clock,
        epoch: u64,
        frames: u64,
    ) -> Result<(), String> {
        if let Some(source) = value.get("source_integrity") {
            aede_audio::integrity::validate_source_json(source)?;
            clock
                .evidence
                .lock()
                .map_err(|_| "Playback evidence unavailable.")?
                .source = Some(source.clone());
        }
        if let Some(d) = &self.digest {
            let expected = value.get("pcm_sha256").and_then(Value::as_str);
            let result = expected
                .ok_or_else(|| "Missing advertised PCM SHA-256.".to_string())
                .and_then(|s| d.compare(epoch, frames, s));
            self.publish(
                clock,
                if result.is_ok() {
                    Verdict::Verified
                } else {
                    Verdict::Failed
                },
                expected,
            )?;
            result?;
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "crossfade_integrity_tests.rs"]
mod tests;
