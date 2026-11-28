//! Bounded, account-owned decoded PCM ingress for embedded players on non-tap platforms.
use super::MediaSource;
use serde::Deserialize;
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
};
/// Only the main media elements or the explicitly selected public embedded player can feed a voice.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaRoute {
    /// Account document audio/video elements.
    Main,
    /// Selected official public player, without native IPC authority.
    Embedded,
}
/// Real silent worklet priming, never fabricated source audio or listening evidence.
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MediaCapture {
    /// Opaque capture generation, unrelated to account credentials.
    pub token: String,
    /// Decoded stereo input clock in frames per second.
    pub rate: u32,
    /// Admitted document class.
    pub route: MediaRoute,
    /// Real silent priming block, interleaved stereo.
    pub initial: Vec<f64>,
}
/// Complete stereo frames from one decoder graph; no paths, commands or account data.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MediaPacket {
    /// Opaque capture generation, unrelated to account credentials.
    pub token: String,
    /// Opaque decoder graph identity.
    pub voice: String,
    /// Monotonic block sequence for this decoder graph.
    pub sequence: u64,
    /// At least one attached element is playing.
    pub active: bool,
    /// Admitted document class.
    pub route: MediaRoute,
    /// Complete, finite interleaved stereo samples.
    pub samples: Vec<f64>,
}
/// One retained native ingress; only its exact account and capture token may publish PCM.
#[derive(Default, Clone)]
pub struct MediaInput(Arc<Mutex<Option<Input>>>);
struct Input {
    owner: String,
    token: String,
    route: MediaRoute,
    rate: u32,
    voice: String,
    sequence: u64,
    frames: VecDeque<[f64; 2]>,
    error: String,
}
struct Source {
    input: MediaInput,
    owner: String,
    rate: u32,
}
fn block(samples: &[f64]) -> Result<(), String> {
    if samples.is_empty()
        || samples.len() > 8192
        || !samples.len().is_multiple_of(2)
        || samples.iter().any(|v| !v.is_finite() || v.abs() > 1e12)
    {
        return Err("Bloc PCM des médias invalide.".into());
    }
    Ok(())
}
impl MediaInput {
    /// Install a new exact capture token; a retired owner's consumer cannot read a replacement.
    pub fn arm(&self, owner: &str, capture: MediaCapture) -> Result<Box<dyn MediaSource>, String> {
        let rate = capture.rate;
        self.activate(owner, capture)?;
        Ok(Box::new(Source {
            input: self.clone(),
            owner: owner.into(),
            rate,
        }))
    }
    /// Replace only the decoded ingress after a ready output adopts this exact owner.
    pub fn activate(&self, owner: &str, capture: MediaCapture) -> Result<(), String> {
        block(&capture.initial)?;
        if owner.is_empty()
            || capture.token.len() != 32
            || !capture.token.bytes().all(|b| b.is_ascii_hexdigit())
            || capture.rate != 48000
            || capture.initial.iter().any(|v| *v != 0.)
        {
            return Err("Préparation PCM des médias invalide.".into());
        }
        *self
            .0
            .lock()
            .map_err(|_| "Entrée des médias indisponible.")? = Some(Input {
            owner: owner.into(),
            token: capture.token,
            route: capture.route,
            rate: capture.rate,
            voice: String::new(),
            sequence: 0,
            frames: capture
                .initial
                .as_chunks::<2>()
                .0
                .iter()
                .map(|s| [s[0], s[1]])
                .collect(),
            error: String::new(),
        });
        Ok(())
    }

    /// Validate before publishing. Sequence gaps and overflow stop the voice instead of dropping PCM.
    pub fn push(&self, owner: &str, packet: MediaPacket) -> Result<(), String> {
        block(&packet.samples)?;
        if packet.voice.is_empty()
            || packet.voice.len() > 64
            || !packet
                .voice
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
            || packet.sequence == 0
            || packet.sequence > 9_007_199_254_740_991
        {
            return Err("Identité PCM des médias invalide.".into());
        }
        let mut slot = self
            .0
            .lock()
            .map_err(|_| "Entrée des médias indisponible.")?;
        let input = slot
            .as_mut()
            .filter(|i| i.owner == owner && i.token == packet.token)
            .ok_or("La capture des médias a changé.")?;
        if packet.route != input.route || (input.voice != packet.voice && !packet.active) {
            return Ok(());
        }
        if input.voice != packet.voice {
            input.voice = packet.voice;
            input.sequence = packet.sequence - 1;
            input.frames.clear();
        }
        if !input.error.is_empty() {
            return Err(input.error.clone());
        }
        if packet.sequence != input.sequence + 1
            || input.frames.len() + packet.samples.len() / 2 > input.rate as usize / 2
        {
            input.error =
                "La transmission PCM des médias a perdu des données. Relancez la lecture.".into();
            return Err(input.error.clone());
        }
        input.sequence = packet.sequence;
        input.frames.extend(
            packet
                .samples
                .as_chunks::<2>()
                .0
                .iter()
                .map(|s| [s[0], s[1]]),
        );
        Ok(())
    }
    /// Exact capture admission for cleanup: an older preparation cannot stop its successor.
    pub fn matches(&self, owner: &str, token: &str) -> bool {
        self.0.lock().is_ok_and(|slot| {
            slot.as_ref()
                .is_some_and(|input| input.owner == owner && input.token == token)
        })
    }
    /// Exact-owner cleanup cannot retire a replacement account.
    pub fn retire(&self, owner: &str) {
        if let Ok(mut slot) = self.0.lock()
            && slot.as_ref().is_some_and(|i| i.owner == owner)
        {
            *slot = None;
        }
    }
}
impl MediaSource for Source {
    fn sample_rate(&self) -> u32 {
        self.rate
    }
    fn read(&mut self, output: &mut [[f64; 2]]) -> Result<usize, String> {
        let mut slot = self
            .input
            .0
            .lock()
            .map_err(|_| "Entrée des médias indisponible.")?;
        let input = slot
            .as_mut()
            .filter(|i| i.owner == self.owner && i.rate == self.rate)
            .ok_or("La capture des médias a changé.")?;
        if !input.error.is_empty() {
            return Err(input.error.clone());
        }
        let count = output.len().min(input.frames.len());
        for frame in &mut output[..count] {
            *frame = input
                .frames
                .pop_front()
                .ok_or("Bloc PCM des médias incomplet.")?;
        }
        Ok(count)
    }
    fn restart(&mut self) -> Result<(), String> {
        Ok(())
    }
}
#[cfg(test)]
#[path = "media_input_tests.rs"]
mod tests;
