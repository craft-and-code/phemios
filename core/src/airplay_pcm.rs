//! One explicitly owned, bounded post-DSP PCM destination; never a device mixdown.
use aede_audio::ring::{Consumer, Producer, RingBuffer};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
/// Admitted native PCM clock and explicit WAVE speaker positions.
pub struct Format {
    /// Frames per second, without an implicit device-clock conversion.
    pub rate: u32,
    /// Number of complete words per frame.
    pub channels: u16,
    /// Speaker positions in ascending WAVE mask order.
    pub mask: u32,
    /// Precision of the final integer grid, before network encoding.
    pub bits: u16,
}
impl Format {
    fn validate(self) -> Result<(), String> {
        let layout = aede_audio::dsp::ChannelLayout::Mask(self.mask);
        if !(8000..=384000).contains(&self.rate)
            || !(1..=8).contains(&self.channels)
            || !matches!(self.bits, 24 | 32)
            || layout.channels() != self.channels
            || layout.ffmpeg_name().is_none()
        {
            return Err("Format PCM TV non pris en charge.".into());
        }
        Ok(())
    }
}
/// The owned TV destination receives post-DSP PCM with the original speaker layout.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Target {
    /// Native PCM32 for AirPlay ALAC or user-selected AAC.
    AirPlay,
    /// Native-rate FLAC, PCM24 for known <=24-bit sources and PCM32 otherwise.
    Chromecast,
}
impl Target {
    pub(crate) fn bits(self, source: Option<u16>) -> u16 {
        if self == Self::Chromecast && source.is_some_and(|bits| (1..=24).contains(&bits)) {
            24
        } else {
            32
        }
    }
}
struct State {
    format: Option<Format>,
    consumer: Option<Consumer<[i32; 8]>>,
    error: Option<String>,
    origin: std::time::Instant,
    read_frames: u64,
}
pub(crate) struct Destination {
    pub(crate) target: Target,
    authority: Mutex<Option<(crate::network::Client, String)>>,
    active: AtomicBool,
    epoch: AtomicU64,
    state: Mutex<State>,
}
impl Destination {
    pub(crate) fn format(&self) -> Result<Option<Format>, String> {
        if !self.active() {
            return Err("Destination TV retirée.".into());
        }
        let state = self
            .state
            .lock()
            .map_err(|_| "Destination TV indisponible.")?;
        if let Some(error) = &state.error {
            return Err(error.clone());
        }
        Ok(state.format)
    }
    pub(crate) fn fail(&self, error: &str) {
        if let Ok(mut state) = self.state.lock()
            && state.error.is_none()
        {
            state.error = Some(error.to_owned());
        }
    }

    pub(crate) fn active(&self) -> bool {
        self.active.load(Ordering::Acquire)
    }
    pub(crate) fn admit_client(&self, client: &crate::network::Client) -> Result<(), String> {
        let authority = self
            .authority
            .lock()
            .map_err(|_| "Autorité du partage TV indisponible.")?;
        if authority
            .as_ref()
            .is_some_and(|(owner, _)| !owner.same_session(client))
        {
            return Err(
                "Arrêtez le partage TV avant de changer de compte ou de source audio.".into(),
            );
        }
        Ok(())
    }
    pub(crate) fn admit_scope(&self, scope: &str) -> Result<(), String> {
        let authority = self
            .authority
            .lock()
            .map_err(|_| "Autorité du partage TV indisponible.")?;
        if authority.as_ref().is_some_and(|(_, owner)| owner != scope) {
            return Err(
                "Arrêtez le partage TV avant de changer de compte ou de source audio.".into(),
            );
        }
        Ok(())
    }
}
pub(crate) type Route = Arc<Mutex<Option<Arc<Destination>>>>;
#[derive(Clone, Copy)]
/// One bounded read with an integer frame clock and publisher ownership.
pub struct Read {
    /// Format captured under the same queue lock as these complete frames.
    pub format: Option<Format>,
    /// Complete frames copied into the caller's buffer.
    pub frames: usize,
    /// Changes when an output actor reopens, including seek and source changes.
    pub epoch: u64,
    /// First returned frame on this publisher's clock.
    pub position: u64,
    /// First returned frame relative to the current monotonic host instant.
    pub offset_ns: i64,
}
/// The owner must retain this lease until native presentation and output retirement finish.
pub struct Lease(Arc<Destination>);
impl Lease {
    #[cfg(test)]
    pub(crate) fn begin(route: &Route) -> Result<Self, String> {
        Self::install(route, None, Target::AirPlay)
    }
    fn install(
        route: &Route,
        authority: Option<(crate::network::Client, String)>,
        target: Target,
    ) -> Result<Self, String> {
        let mut active = route.lock().map_err(|_| "Destination TV indisponible.")?;
        if active
            .as_ref()
            .is_some_and(|p| p.active.load(Ordering::Acquire))
        {
            return Err("Une destination TV est déjà active.".into());
        }
        let lease = Self::for_target(target);
        *lease
            .0
            .authority
            .lock()
            .map_err(|_| "Autorité du partage TV indisponible.")? = authority;
        *active = Some(lease.0.clone());
        Ok(lease)
    }
    pub(crate) fn begin_owned(
        route: &Route,
        client: crate::network::Client,
        scope: String,
        target: Target,
    ) -> Result<Self, String> {
        Self::install(route, Some((client, scope)), target)
    }
    /// Retire before asynchronous native shutdown can reopen local playback.
    pub fn close(&self) {
        self.0.active.store(false, Ordering::Release);
        if let Ok(mut authority) = self.0.authority.lock() {
            authority.take();
        }
        if let Ok(mut state) = self.0.state.lock() {
            state.consumer.take();
        }
    }
    #[cfg(test)]
    fn isolated() -> Self {
        Self::for_target(Target::AirPlay)
    }
    fn for_target(target: Target) -> Self {
        Self(Arc::new(Destination {
            target,
            authority: Mutex::new(None),
            active: AtomicBool::new(true),
            epoch: AtomicU64::new(0),
            state: Mutex::new(State {
                format: None,
                consumer: None,
                error: None,
                origin: std::time::Instant::now(),
                read_frames: 0,
            }),
        }))
    }
    /// Current admitted format, or the latched bounded-queue failure.
    pub fn format(&self) -> Result<Option<Format>, String> {
        self.0.format()
    }
    /// Reads only complete output words; the native encoder owns codec conversion.
    pub fn read(&self, target: &mut [[i32; 8]]) -> Result<Read, String> {
        self.read_format(target, None)
    }
    /// A format change returns its new header without consuming words for the previous encoder.
    pub fn read_format(
        &self,
        target: &mut [[i32; 8]],
        expected: Option<Format>,
    ) -> Result<Read, String> {
        if !self.0.active() {
            return Err("Destination TV retirée.".into());
        }
        if target.len() > 8192 {
            return Err("Réserve PCM TV trop grande.".into());
        }
        let mut state = self
            .0
            .state
            .lock()
            .map_err(|_| "Destination TV indisponible.")?;
        if let Some(error) = &state.error {
            return Err(error.clone());
        }
        let format = state.format;
        let position = state.read_frames;
        let elapsed = state.origin.elapsed().as_nanos().min(i64::MAX as u128) as i64;
        let offset_ns = state.format.map_or(0, |f| {
            (u128::from(position) * 1_000_000_000 / u128::from(f.rate)).min(i64::MAX as u128) as i64
        }) - elapsed;
        let epoch = self.0.epoch.load(Ordering::Acquire);
        let mismatch = expected.is_some_and(|expected| format != Some(expected));
        let Some(consumer) = state.consumer.as_mut().filter(|_| !mismatch) else {
            return Ok(Read {
                format,
                frames: 0,
                epoch,
                position,
                offset_ns,
            });
        };
        let mut frames = 0;
        for frame in target {
            let Ok(value) = consumer.pop() else {
                break;
            };
            *frame = value;
            frames += 1;
        }
        state.read_frames += frames as u64;
        Ok(Read {
            format,
            frames,
            epoch,
            position,
            offset_ns,
        })
    }
}
impl Drop for Lease {
    fn drop(&mut self) {
        self.close();
    }
}
pub(crate) fn current(route: &Route) -> Option<Arc<Destination>> {
    route
        .lock()
        .ok()?
        .as_ref()
        .cloned()
        .filter(|p| p.active.load(Ordering::Acquire))
}
pub(crate) struct Sender {
    destination: Arc<Destination>,
    producer: Producer<[i32; 8]>,
    pending: Option<Consumer<[i32; 8]>>,
    epoch: u64,
}
impl Sender {
    pub(crate) fn new(destination: Arc<Destination>, capacity: usize) -> Self {
        let (producer, consumer) = RingBuffer::new(capacity);
        Self {
            destination,
            producer,
            pending: Some(consumer),
            epoch: 0,
        }
    }
    /// Publish the final speaker format, after source admission rather than provisional stereo.
    pub(crate) fn admit(&mut self, format: Format) -> Result<(), String> {
        format.validate()?;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        let mut state = loop {
            let state = self
                .destination
                .state
                .lock()
                .map_err(|_| "Destination TV indisponible.")?;
            if self.destination.target == Target::AirPlay
                && state.error.is_none()
                && state.format.is_some_and(|old| old != format)
                && state
                    .consumer
                    .as_ref()
                    .is_some_and(|queue| queue.slots() > 0)
                && self.destination.active()
            {
                drop(state);
                if std::time::Instant::now() >= deadline {
                    self.destination
                        .fail("Le partage TV ne termine pas le format précédent.");
                    return Err("Le partage TV ne termine pas le format précédent.".into());
                }
                std::thread::sleep(std::time::Duration::from_millis(1));
                continue;
            }
            break state;
        };
        if !self.destination.active.load(Ordering::Acquire) {
            return Err("Destination TV retirée.".into());
        }
        if (self.destination.target != Target::AirPlay || self.pending.is_none())
            && state.format.is_some_and(|old| old != format)
        {
            let error = "Le format PCM a changé. Relancez le partage TV pour conserver la fréquence et les canaux d’origine.".to_string();
            state.error = Some(error.clone());
            return Err(error);
        }
        if let Some(error) = &state.error {
            return Err(error.clone());
        }
        if self.pending.is_none() {
            return if self.epoch == self.destination.epoch.load(Ordering::Acquire) {
                Ok(())
            } else {
                Err("Destination TV retirée.".into())
            };
        }
        state.origin = std::time::Instant::now();
        state.read_frames = 0;
        state.format = Some(format);
        state.consumer = self.pending.take();
        self.epoch = self.destination.epoch.fetch_add(1, Ordering::AcqRel) + 1;
        Ok(())
    }
    /// Keep a complete pending block while the AirPlay writer briefly stops pulling.
    /// This runs on the software TV worker and is interruptible during output retirement.
    pub(crate) fn write_clocked(
        &mut self,
        frames: &[[i32; 8]],
        stopping: &AtomicBool,
    ) -> Result<Duration, String> {
        if self.destination.target != Target::AirPlay || self.producer.slots() >= frames.len() {
            self.write(frames)?;
            return Ok(Duration::ZERO);
        }
        let blocked = Instant::now();
        while self.producer.slots() < frames.len() && blocked.elapsed() < Duration::from_secs(2) {
            if stopping.load(Ordering::Acquire)
                || !self.destination.active()
                || self.destination.epoch.load(Ordering::Acquire) != self.epoch
            {
                return Err("Destination TV retirée.".into());
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        if stopping.load(Ordering::Acquire) {
            return Err("Destination TV retirée.".into());
        }
        self.write(frames)?;
        Ok(blocked.elapsed())
    }

    pub(crate) fn write(&mut self, frames: &[[i32; 8]]) -> Result<(), String> {
        if self.epoch == 0
            || !self.destination.active.load(Ordering::Acquire)
            || self.destination.epoch.load(Ordering::Acquire) != self.epoch
        {
            return Err("Destination TV retirée.".into());
        }
        if self.producer.slots() < frames.len() {
            let error = "Le partage TV ne consomme plus le son assez vite.".to_string();
            if let Ok(mut state) = self.destination.state.lock() {
                state.error = Some(error.clone());
            }
            return Err(error);
        }
        for frame in frames {
            self.producer
                .push(*frame)
                .map_err(|_| "Réserve PCM TV indisponible.")?;
        }
        Ok(())
    }
}
#[cfg(test)]
#[path = "airplay_pcm_tests.rs"]
mod tests;
