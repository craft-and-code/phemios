//! Transient native sleep fade; interpolation stays in the shared Aède DSP gain stage.
use aede_audio::dsp::{Dsp, PcmFormat};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Instant;
#[derive(Debug)]
pub(super) struct SleepSignals {
    pub revision: AtomicU64,
    pub active: AtomicBool,
    wake: AtomicBool,
    completed: AtomicU64,
    deadline: AtomicU64,
    epoch: Instant,
}
impl Default for SleepSignals {
    fn default() -> Self {
        Self {
            revision: AtomicU64::new(0),
            active: AtomicBool::new(false),
            wake: AtomicBool::new(false),
            completed: AtomicU64::new(0),
            deadline: AtomicU64::new(0),
            epoch: Instant::now(),
        }
    }
}
impl SleepSignals {
    pub fn now(&self) -> u64 {
        self.epoch.elapsed().as_millis().min(u128::from(u64::MAX)) as u64
    }
    pub fn start(&self) {
        self.deadline
            .store(self.now().saturating_add(10_000), Ordering::Relaxed);
        self.completed.store(0, Ordering::Relaxed);
        self.wake.store(false, Ordering::Relaxed);
        self.active.store(true, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }
    pub fn start_wake(&self) {
        self.deadline.store(0, Ordering::Relaxed);
        self.completed.store(0, Ordering::Relaxed);
        self.active.store(false, Ordering::Relaxed);
        self.wake.store(true, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }
    pub fn wake_pending(&self) -> bool {
        self.wake.load(Ordering::Acquire) && self.deadline.load(Ordering::Relaxed) == 0
    }
    fn complete(&self, revision: u64) {
        // A retired output callback must neither complete nor overwrite a newer fade.
        self.completed.fetch_max(revision, Ordering::Release);
    }
    pub fn take_completed(&self) -> bool {
        let completed = self.completed.swap(0, Ordering::AcqRel);
        completed != 0
            && completed == self.revision.load(Ordering::Acquire)
            && self.active.load(Ordering::Acquire)
    }
    pub fn cancel(&self) {
        self.active.store(false, Ordering::Relaxed);
        self.wake.store(false, Ordering::Relaxed);
        self.completed.store(0, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }
}
pub(super) struct Fade {
    dsp: Dsp,
    rate: u32,
    revision: u64,
    remaining: u64,
    active: bool,
    wake: bool,
}
impl Fade {
    pub fn new(rate: u32) -> Result<Self, String> {
        Ok(Self {
            dsp: Dsp::new(PcmFormat::new(rate, 1).map_err(|_| "Fréquence de fondu invalide.")?),
            rate,
            revision: 0,
            remaining: 0,
            active: false,
            wake: false,
        })
    }
    pub fn factor(&mut self, signal: &SleepSignals, now: u64) -> f32 {
        let revision = signal.revision.load(Ordering::Acquire);
        if revision != self.revision {
            self.revision = revision;
            self.wake = signal.wake.load(Ordering::Relaxed);
            self.active = self.wake || signal.active.load(Ordering::Relaxed);
            if self.wake {
                let _ = signal.deadline.compare_exchange(
                    0,
                    now.saturating_add(10_000),
                    Ordering::AcqRel,
                    Ordering::Relaxed,
                );
            }
            let ms = signal
                .deadline
                .load(Ordering::Relaxed)
                .saturating_sub(now)
                .min(10_000);
            self.remaining = if self.active {
                ms * u64::from(self.rate) / 1000
            } else {
                u64::from(self.rate) / 200
            };
            let progress = ms as f32 / 10_000.;
            let seed = if self.wake { 1. - progress } else { progress }.max(1e-8);
            let prepared = (!self.active || self.dsp.set_gain_db(20. * seed.log10(), 0).is_ok())
                && self
                    .dsp
                    .set_gain_db(
                        if self.active && !self.wake { -160. } else { 0. },
                        self.remaining,
                    )
                    .is_ok();
            if self.wake && ms == 10_000 && prepared {
                return 0.;
            }
            if !prepared {
                self.remaining = 0;
            }
            if self.active && !self.wake && self.remaining == 0 {
                signal.complete(self.revision);
            }
        }
        if self.active && !self.wake && self.remaining == 0 {
            return 0.;
        }
        if (!self.active || self.wake) && self.remaining == 0 {
            return 1.;
        }
        let mut gain = [1.];
        if self.dsp.process(&mut gain).is_err() {
            if !self.wake {
                signal.complete(self.revision);
            }
            return if self.wake { 1. } else { 0. };
        }
        self.remaining = self.remaining.saturating_sub(1);
        if self.active && !self.wake && self.remaining == 0 {
            signal.complete(self.revision);
            return 0.;
        }
        gain[0]
    }
}
#[cfg(test)]
#[path = "sleep_tests.rs"]
mod tests;
