//! One post-mix processor owns volume, FIR history and protection outside the callback.
use aede_audio::dsp::effects::{LimiterStats, Pipeline, Profile};
use std::collections::VecDeque;
pub(super) struct Post {
    rate: u32,
    pub profile: Profile,
    pipeline: Pipeline,
    ready: VecDeque<[f32; 2]>,
    volume: f64,
    step: f64,
    target: f64,
    remaining: usize,
    pub finished: bool,
    input: u64,
    produced: u64,
}
impl Post {
    pub fn new(rate: u32, profile: Profile, volume: f32) -> Result<Self, String> {
        if !volume.is_finite() || !(0. ..=1.).contains(&volume) {
            return Err("Volume invalide.".into());
        }
        let pipeline = Pipeline::new(rate, &profile).map_err(|e| e.to_string())?;
        Ok(Self {
            rate,
            profile,
            pipeline,
            ready: VecDeque::new(),
            volume: f64::from(volume),
            step: 0.,
            target: f64::from(volume),
            remaining: 0,
            finished: false,
            input: 0,
            produced: 0,
        })
    }
    pub fn push(&mut self, frame: [f32; 2], volume: f32) -> Result<(), String> {
        if !volume.is_finite() || !(0. ..=1.).contains(&volume) {
            return Err("Volume invalide.".into());
        }
        let target = f64::from(volume);
        if target != self.target {
            self.target = target;
            self.remaining = (self.rate as usize / 200).max(1);
            self.step = (target - self.volume) / self.remaining as f64;
        }
        if self.remaining > 0 {
            self.volume += self.step;
            self.remaining -= 1;
            if self.remaining == 0 {
                self.volume = self.target;
            }
        }
        let frame = frame.map(|v| (f64::from(v) * self.volume) as f32);
        self.input = self.input.checked_add(1).ok_or("Longueur DSP invalide.")?;
        let produced = self.pipeline.push(&[frame]).map_err(|e| e.to_string())?;
        self.produced = self
            .produced
            .checked_add(produced.len() as u64)
            .ok_or("Longueur DSP invalide.")?;
        self.ready.extend(produced);
        Ok(())
    }
    pub fn pop(&mut self) -> Option<[f32; 2]> {
        self.ready.pop_front()
    }
    pub fn buffered(&self) -> usize {
        self.ready.len()
    }
    pub fn guarded_samples(&self) -> u64 {
        self.pipeline.guarded_samples()
    }
    pub fn stats(&self) -> Option<LimiterStats> {
        self.pipeline.stats()
    }
    /// Extend only the final visit with the causal FIR tail; latency itself adds no frames.
    pub fn finish(&mut self) -> Result<usize, String> {
        if self.finished {
            return Ok(0);
        }
        self.finished = true;
        let output = self.pipeline.finish().map_err(|e| e.to_string())?;
        self.produced = self
            .produced
            .checked_add(output.len() as u64)
            .ok_or("Longueur DSP invalide.")?;
        self.ready.extend(output);
        let tail = self
            .produced
            .checked_sub(self.input)
            .ok_or("Longueur DSP invalide.")?;
        usize::try_from(tail).map_err(|_| "Longueur DSP invalide.".into())
    }
}
#[cfg(test)]
#[path = "post_processing_tests.rs"]
mod tests;
