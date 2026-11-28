//! One source-owned external PCM worker shares the catalogue DSP and final device mapping.
//! Admission, suspension and exact-lease cleanup share one lock/lifetime in this coordinator.
use super::{
    Player, Policy,
    output::{Output, Signals},
};
use aede_audio::playback::{MediaProcessor, PlaybackProfile};
use serde::Serialize;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicU64, Ordering},
};
use std::time::{Duration, Instant};
#[path = "media_worker.rs"]
mod worker;

/// Decoder/capture boundary, owned and polled only by the producer thread.
/// A source must remain locally suppressed while suspended or failed; Drop releases that lease.
pub trait MediaSource {
    /// Actual stereo PCM input clock. No source precision is inferred from this value.
    fn sample_rate(&self) -> u32;
    /// Read at most the supplied complete float64 frames without blocking indefinitely.
    fn read(&mut self, frames: &mut [[f64; 2]]) -> Result<usize, String>;
    /// Re-admit a changed physical clock before resuming. Keep the old mute until replacement succeeds.
    fn restart(&mut self) -> Result<(), String>;
}

/// Processing evidence only: the external media element still owns its clock and listening history.
#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStatus {
    /// Monotonic native capture lease, never a catalogue identity.
    pub revision: u64,
    /// A DSP producer and final PCM output have both been admitted.
    pub ready: bool,
    /// The device has been released while the source suppression lease remains.
    pub suspended: bool,
    /// Actual decoder/capture rate.
    pub input_rate: u32,
    /// Negotiated physical PCM rate after shared conversion.
    pub output_rate: u32,
    /// Accepted source frames; not a listening-history or media-position counter.
    pub processed_frames: u64,
    /// Current bounded processing failure; suppressed source audio is not released on error.
    pub error: String,
}
#[derive(Clone)]
struct MediaConfiguration {
    device: String,
    policy: String,
    profile: PlaybackProfile,
    token: Arc<()>,
}
impl Default for MediaConfiguration {
    fn default() -> Self {
        Self {
            device: String::new(),
            policy: "without-effects".into(),
            profile: PlaybackProfile::default(),
            token: Arc::new(()),
        }
    }
}
pub(super) struct MediaWorker {
    revision: u64,
    scope: String,
    reopen: AtomicBool,
    stop: Arc<AtomicBool>,
    suspend: Arc<AtomicBool>,
    attempt: Arc<AtomicU64>,
    gate: Arc<Mutex<()>>,
    level: Arc<AtomicU64>,
    selection: Arc<Mutex<MediaConfiguration>>,
    status: Arc<Mutex<MediaStatus>>,
    handle: std::thread::JoinHandle<()>,
}
fn admit(policy: &str, device: &str) -> Result<(), String> {
    let policy = Policy::parse(policy)?;
    if policy.original() || device.starts_with('@') || device.len() > 2048 {
        return Err("Cette source nécessite une sortie PCM. Le bit-perfect et le DoP restent réservés aux sources originales compatibles.".into());
    }
    Ok(())
}
impl MediaWorker {
    pub(super) fn retire(self) -> Result<(), String> {
        self.stop.store(true, Ordering::Release);
        self.handle
            .join()
            .map_err(|_| "Arrêt du DSP des médias interrompu.".into())
    }
    fn snapshot(&self) -> Result<MediaStatus, String> {
        self.status
            .lock()
            .map(|s| s.clone())
            .map_err(|_| "État du DSP des médias indisponible.".into())
    }
    fn wait(&self, ready: bool) -> Result<MediaStatus, String> {
        let deadline = Instant::now() + Duration::from_secs(4);
        loop {
            let state = self.snapshot()?;
            if !state.error.is_empty() {
                return Err(state.error);
            }
            if state.ready == ready && (!ready || !state.suspended) {
                return Ok(state);
            }
            if Instant::now() >= deadline || self.handle.is_finished() {
                return Err("Le DSP des médias n’a pas confirmé la sortie audio.".into());
            }
            std::thread::sleep(Duration::from_millis(2));
        }
    }
}
impl Player {
    /// Arm the native app-owned media source after the catalogue renderer has acknowledged Pause.
    /// Original-word modes are refused before a device, process tap or worker is created.
    pub fn start_media_source(
        &self,
        scope: String,
        device: String,
        policy: String,
        profile: String,
        prepare: impl FnOnce() -> Result<(), String>,
        open: impl FnMut() -> Result<Box<dyn MediaSource>, String> + Send + 'static,
        current: impl Fn() -> Result<(), String> + Send + 'static,
    ) -> Result<MediaStatus, String> {
        admit(&policy, &device)?;
        let profile = PlaybackProfile::from_json(&profile)?;
        aede_audio::room_capture::admit_playback()?;
        current()?;
        if self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .status
            == "playing"
        {
            return Err("Mettez la lecture native en pause avant de démarrer ce média.".into());
        }
        let mut slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        if slot
            .as_ref()
            .is_some_and(|w| w.scope != scope || w.handle.is_finished())
            && let Some(old) = slot.take()
        {
            old.retire()?;
        }
        if slot.is_none() {
            let revision = self.media_revision.fetch_add(1, Ordering::Relaxed);
            let status = Arc::new(Mutex::new(MediaStatus {
                revision,
                suspended: true,
                ..Default::default()
            }));
            let stop = Arc::new(AtomicBool::new(false));
            let suspend = Arc::new(AtomicBool::new(true));
            let attempt = Arc::new(AtomicU64::new(0));
            let gate = Arc::new(Mutex::new(()));
            let level = Arc::new(AtomicU64::new(self.signals.volume.load(Ordering::Acquire)));
            let selection = Arc::new(Mutex::new(MediaConfiguration {
                device: device.clone(),
                policy: policy.clone(),
                profile: profile.clone(),
                token: Arc::new(()),
            }));
            let worker = worker::Worker {
                stop: stop.clone(),
                suspend: suspend.clone(),
                attempt: attempt.clone(),
                gate: gate.clone(),
                level: level.clone(),
                selection: selection.clone(),
                status: status.clone(),
            };
            let handle = std::thread::spawn(move || worker.run(open, current));
            *slot = Some(MediaWorker {
                revision,
                scope,
                reopen: AtomicBool::new(false),
                stop,
                suspend,
                attempt,
                gate,
                level,
                selection,
                status,
                handle,
            });
        }
        let worker = slot.as_ref().ok_or("DSP des médias indisponible.")?;
        {
            let _gate = worker
                .gate
                .lock()
                .map_err(|_| "Sortie des médias indisponible.")?;
            // The prior constructor must finish before its successor installs a PCM input.
            // Source reads use this same gate so a retiring voice cannot consume new priming.
            prepare()?;
            let previous = worker.snapshot()?;
            {
                let mut selection = worker
                    .selection
                    .lock()
                    .map_err(|_| "Sortie des médias indisponible.")?;
                if previous.ready
                    && previous.error.is_empty()
                    && !worker.suspend.load(Ordering::Acquire)
                    && !worker.reopen.load(Ordering::Acquire)
                    && selection.device == device
                    && selection.policy == policy
                    && selection.profile == profile
                {
                    return Ok(previous);
                }
                *selection = MediaConfiguration {
                    device,
                    policy,
                    profile,
                    token: Arc::new(()),
                };
            }
            if let Ok(mut state) = worker.status.lock() {
                state.error.clear();
                state.ready = false;
            }
            worker.attempt.fetch_add(1, Ordering::AcqRel);
            worker.suspend.store(false, Ordering::Release);
        }
        let admitted = worker.wait(true)?;
        worker.reopen.store(false, Ordering::Release);
        Ok(admitted)
    }
    /// Read only the exact lease; late readers never observe another account's media.
    pub fn media_status(&self, revision: u64, scope: &str) -> Result<MediaStatus, String> {
        let slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        slot.as_ref()
            .filter(|w| w.revision == revision && w.scope == scope)
            .map_or_else(|| Ok(MediaStatus::default()), MediaWorker::snapshot)
    }
    /// Refresh this owner's current PCM processing intent without touching original-word output.
    pub fn media_profile(
        &self,
        revision: u64,
        scope: &str,
        profile: &str,
        policy: &str,
    ) -> Result<(), String> {
        admit(policy, "")?;
        let profile = PlaybackProfile::from_json(profile)?;
        let slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        let worker = slot
            .as_ref()
            .filter(|w| w.revision == revision && w.scope == scope)
            .ok_or("La sortie des médias a changé.")?;
        let mut selection = worker
            .selection
            .lock()
            .map_err(|_| "Profil des médias indisponible.")?;
        if selection.policy != policy
            || selection.profile.render != profile.render
            || selection.profile.pre_downmix != profile.pre_downmix
            || selection.profile.effects.ceiling_db != profile.effects.ceiling_db
        {
            worker.reopen.store(true, Ordering::Release);
        }
        selection.profile = profile;
        selection.policy = policy.into();
        selection.token = Arc::new(());
        Ok(())
    }
    /// Apply the active media's effective volume once, preserving the catalogue's saved gain.
    pub fn media_volume(&self, revision: u64, scope: &str, value: f64) -> Result<(), String> {
        if !value.is_finite() || !(0. ..=1.).contains(&value) {
            return Err("Volume des médias invalide.".into());
        }
        let slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        let worker = slot
            .as_ref()
            .filter(|w| w.revision == revision && w.scope == scope)
            .ok_or("La sortie des médias a changé.")?;
        worker.level.store(value.to_bits(), Ordering::Release);
        Ok(())
    }
    /// Release only this exact source-owned capture, including after its session is retired.
    pub fn stop_media(&self, revision: u64, scope: &str) -> Result<(), String> {
        let mut slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        if slot
            .as_ref()
            .is_some_and(|w| w.revision == revision && w.scope == scope)
            && let Some(worker) = slot.take()
        {
            worker.retire()?;
        }
        Ok(())
    }
    pub(super) fn suspend_media(&self) -> Result<(), String> {
        let slot = self
            .media
            .lock()
            .map_err(|_| "DSP des médias indisponible.")?;
        if let Some(worker) = slot.as_ref() {
            {
                let _gate = worker
                    .gate
                    .lock()
                    .map_err(|_| "Sortie des médias indisponible.")?;
                worker.suspend.store(true, Ordering::Release);
            }
            // Keep WebKit suppressed while original PCM/DoP or catalogue audio owns the device.
            // A click inside a paused provider iframe cannot bypass the ordinary media handoff.
            let deadline = Instant::now() + Duration::from_secs(4);
            loop {
                let state = worker.snapshot()?;
                if !state.ready && state.suspended {
                    break;
                }
                if Instant::now() >= deadline {
                    return Err("La sortie des médias ne s’est pas suspendue.".into());
                }
                std::thread::sleep(Duration::from_millis(2));
            }
        }
        Ok(())
    }
}
#[cfg(test)]
#[path = "media_tests.rs"]
mod tests;
