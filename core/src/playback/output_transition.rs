//! Callback silence and the host's playback estimate precede native suspension.
use std::{
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
    time::{Duration, Instant},
};
#[derive(Clone, Copy)]
pub(super) struct Rendered {
    pub audio: bool,
    pub silent_tail: bool,
}
pub(super) struct Quiescence {
    origin: Instant,
    silent: AtomicBool,
    until: AtomicU64,
}
impl Default for Quiescence {
    fn default() -> Self {
        Self {
            origin: Instant::now(),
            silent: AtomicBool::new(false),
            until: AtomicU64::new(0),
        }
    }
}
fn nanos(value: Duration) -> u64 {
    value.as_nanos().min(u128::from(u64::MAX)) as u64
}
impl Quiescence {
    pub fn elapsed(&self) -> Duration {
        self.origin.elapsed()
    }
    pub fn request(&self) {
        self.silent.store(false, Ordering::Release);
    }
    pub fn observe(
        &self,
        at: Duration,
        rendered: Rendered,
        paused: bool,
        latency: Duration,
        buffer: Duration,
    ) {
        if rendered.audio {
            self.until.fetch_max(
                nanos(at.saturating_add(latency).saturating_add(buffer)),
                Ordering::Release,
            );
        }
        self.silent
            .store(paused && rendered.silent_tail, Ordering::Release);
    }
    pub fn ready(&self, now: Duration) -> bool {
        self.silent.load(Ordering::Acquire) && nanos(now) >= self.until.load(Ordering::Acquire)
    }
}
pub(super) fn suspend(
    mut ready: impl FnMut() -> Result<bool, String>,
    mut wait: impl FnMut(),
    pause: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    while !ready()? {
        wait();
    }
    pause()
}
#[cfg(test)]
#[path = "output_transition_tests.rs"]
mod tests;
