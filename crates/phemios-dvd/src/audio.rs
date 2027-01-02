use crate::Format;
use std::{
    collections::VecDeque,
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant},
};
#[derive(Default)]
struct Buffer {
    frames: VecDeque<(i64, [f64; 8])>,
    clock: Option<(Instant, i64)>,
    format: Option<Format>,
    order: [usize; 8],
    error: String,
    retired: bool,
    awaiting_frames: bool,
    discard: bool,
    /// The current clip is being replaced: its remaining audio has no listener.
    replacing: bool,
    ending: Option<u64>,
    drained: Option<u64>,
}
/// Bounded native-clock decoded PCM. No optical work or waiting occurs in an output callback.
#[derive(Clone, Default)]
pub struct Pcm(Arc<(Mutex<Buffer>, Condvar)>);
impl Pcm {
    /// Latest native source format, absent until a DVD menu/title actually supplies audio.
    pub fn format(&self) -> Result<Option<Format>, String> {
        let s = self.0.0.lock().map_err(|_| "Format DVD indisponible.")?;
        if !s.error.is_empty() {
            return Err(s.error.clone());
        }
        Ok(if s.awaiting_frames { None } else { s.format })
    }
    /// Read complete already-paced frames; all inactive bus slots are exact zero.
    pub fn read(&self, output: &mut [[f64; 8]]) -> Result<usize, String> {
        self.read_inner(None, output)
    }
    /// Refuse a changed decoder epoch atomically with consuming frames.
    pub fn read_epoch(&self, epoch: u64, output: &mut [[f64; 8]]) -> Result<usize, String> {
        self.read_inner(Some(epoch), output)
    }
    fn read_inner(&self, epoch: Option<u64>, output: &mut [[f64; 8]]) -> Result<usize, String> {
        let mut state = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        if !state.error.is_empty() {
            return Err(state.error.clone());
        }
        if state.retired {
            return Err("Lecture DVD terminée.".into());
        }
        if epoch.is_some_and(|e| state.format.is_none_or(|f| f.epoch != e)) {
            return Ok(0);
        }
        let now = state
            .clock
            .map(|(at, base)| {
                base.saturating_add(at.elapsed().as_micros().min(i64::MAX as u128) as i64)
            })
            .unwrap_or(i64::MAX);
        let n = output.len().min(
            state
                .frames
                .iter()
                .take_while(|(pts, _)| *pts <= now)
                .count(),
        );
        for frame in &mut output[..n] {
            *frame = state.frames.pop_front().ok_or("Audio DVD incomplet.")?.1;
        }
        self.0.1.notify_all();
        Ok(n)
    }
    /// Discard stale audio at a transport boundary while retaining the current format.
    pub fn clear(&self) {
        self.clear_inner(false);
    }
    fn clear_inner(&self, awaiting_frames: bool) {
        if let Ok(mut s) = self.0.0.lock() {
            s.frames.clear();
            s.awaiting_frames = awaiting_frames;
            s.discard = true;
            s.ending = None;
            s.drained = None;
        }
        self.0.1.notify_all();
    }
    /// A successor control cannot advertise the previous decoder's format before fresh PCM.
    pub(crate) fn await_frames(&self) {
        self.clear_inner(true);
    }

    /// Drop everything a retiring decoder still delivers, so that stopping it never waits for
    /// an output that has already moved on. Reopen once the decoder has been joined.
    pub(crate) fn replacing(&self, replacing: bool) {
        if replacing {
            self.clear();
        }
        if let Ok(mut s) = self.0.0.lock() {
            s.replacing = replacing;
        }
        self.0.1.notify_all();
    }

    fn flush(&self) -> Result<(), String> {
        let preserve = !self
            .0
            .0
            .lock()
            .map_err(|_| "Audio DVD indisponible.")?
            .discard;
        if preserve {
            self.drain()?;
        }
        self.discontinuity();
        Ok(())
    }
    fn discontinuity(&self) {
        if let Ok(mut state) = self.0.0.lock() {
            state.frames.clear();
            state.discard = true;
            state.ending = None;
            state.drained = None;
            if let Some(format) = state.format.as_mut() {
                format.epoch = format.epoch.saturating_add(1);
            }
        }
        self.0.1.notify_all();
    }
    /// Mark actual decoder EOF; pending PCM must reach the DSP before acknowledgement.
    pub fn end(&self, epoch: u64) -> Result<(), String> {
        let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        if s.format.is_some_and(|f| f.epoch == epoch) {
            s.ending = Some(epoch);
        }
        self.0.1.notify_all();
        Ok(())
    }
    /// EOF becomes consumable only after every source frame has been read.
    pub fn ending(&self, epoch: u64) -> Result<bool, String> {
        let s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        Ok(s.ending == Some(epoch) && s.frames.is_empty())
    }
    /// Acknowledge the source and causal DSP tail after the output consumed them.
    pub fn drained(&self, epoch: u64) -> Result<(), String> {
        let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        if s.ending == Some(epoch) && s.frames.is_empty() {
            s.drained = Some(epoch);
        }
        self.0.1.notify_all();
        Ok(())
    }
    pub(crate) fn take_drained(&self) -> Result<Option<u64>, String> {
        Ok(self
            .0
            .0
            .lock()
            .map_err(|_| "Audio DVD indisponible.")?
            .drained
            .take())
    }
    fn drain(&self) -> Result<(), String> {
        let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        if s.discard || s.replacing {
            return Ok(());
        }
        let Some(format) = s.format else {
            return Ok(());
        };
        s.ending = Some(format.epoch);
        let deadline = Instant::now() + Duration::from_secs(5);
        while !s.retired
            && !s.replacing
            && s.ending == Some(format.epoch)
            && s.drained != Some(format.epoch)
        {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("La fin du flux DVD n’a pas été consommée par la sortie audio.".into());
            }
            s = self
                .0
                .1
                .wait_timeout(s, remaining)
                .map_err(|_| "Audio DVD indisponible.")?
                .0;
        }
        Ok(())
    }
    pub(crate) fn retire(&self) {
        if let Ok(mut s) = self.0.0.lock() {
            s.retired = true;
            s.frames.clear();
        }
        self.0.1.notify_all();
    }
    pub(crate) fn clock(&self, base: i64) {
        if let Ok(mut s) = self.0.0.lock() {
            s.clock = Some((Instant::now(), base));
        }
    }
    fn configure(&self, rate: u32, mask: u32, bits: u32) -> Result<(), String> {
        self.drain()?;
        let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        let epoch = s.format.map_or(1, |f| f.epoch.saturating_add(1));
        let (format, order) = Format::vlc(rate, mask, bits, epoch)?;
        s.frames.clear();
        s.format = Some(format);
        s.discard = true;
        s.ending = None;
        s.drained = None;
        s.order = order;
        self.0.1.notify_all();
        Ok(())
    }
    fn native(&self, samples: &[f64], pts: i64) -> Result<(), String> {
        let (format, order) = {
            let s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
            (s.format.ok_or("Format DVD absent.")?, s.order)
        };
        let channels = format.channels();
        if !samples.len().is_multiple_of(channels)
            || samples.len() / channels > 8192
            || samples.iter().any(|v| !v.is_finite() || v.abs() > 1e12)
        {
            return Err("PCM DVD invalide.".into());
        }
        let frames = samples
            .chunks_exact(channels)
            .map(|s| {
                let mut bus = [0.; 8];
                for i in 0..channels {
                    bus[i] = s[order[i]];
                }
                bus
            })
            .collect::<Vec<_>>();
        self.enqueue(format, &frames, pts)
    }
    fn enqueue(&self, format: Format, frames: &[[f64; 8]], pts: i64) -> Result<(), String> {
        let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
        // libVLC admits audio up to two seconds before it is due, and Blu-ray clips use that.
        // Past the pipe, frames are already paced and a short buffer keeps controls immediate.
        let rate = format.sample_rate as usize;
        let capacity = if s.clock.is_some() {
            rate * 5 / 2
        } else {
            rate / 2
        }
        .max(8192);
        if frames.len() > capacity {
            return Err("Bloc DVD trop volumineux.".into());
        }
        let deadline = Instant::now() + Duration::from_millis(400);
        while !s.retired
            && !s.replacing
            && s.format == Some(format)
            && s.frames.len() + frames.len() > capacity
        {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                s.error = "La sortie audio ne consomme plus les données du disque.".into();
                return Err(s.error.clone());
            }
            s = self
                .0
                .1
                .wait_timeout(s, remaining)
                .map_err(|_| "Audio DVD indisponible.")?
                .0;
        }
        if s.retired || s.replacing || s.format != Some(format) {
            return Ok(());
        }
        s.discard = false;
        s.awaiting_frames = false;
        s.frames
            .extend(frames.iter().copied().enumerate().map(|(i, f)| {
                (
                    pts.saturating_add(i as i64 * 1_000_000 / i64::from(format.sample_rate)),
                    f,
                )
            }));
        Ok(())
    }
    pub(crate) fn remote(&self, format: Format, frames: &[[f64; 8]]) -> Result<(), String> {
        format.validate()?;
        let channels = format.channels();
        if frames.is_empty()
            || frames.len() > 512
            || frames.iter().any(|f| {
                f[..channels]
                    .iter()
                    .any(|v| !v.is_finite() || v.abs() > 1e12)
                    || f[channels..].iter().any(|v| *v != 0.)
            })
        {
            return Err("PCM du lecteur DVD invalide.".into());
        }
        {
            let mut s = self.0.0.lock().map_err(|_| "Audio DVD indisponible.")?;
            if s.format.is_some_and(|old| old.epoch > format.epoch) {
                return Ok(());
            }
            if s.format
                .is_some_and(|old| old.epoch == format.epoch && old != format)
            {
                return Err("Métadonnées DVD incohérentes pour ce flux.".into());
            }
            if s.format != Some(format) {
                s.frames.clear();
                s.format = Some(format);
                s.ending = None;
                s.drained = None;
            }
        }
        self.enqueue(format, frames, 0)
    }
    pub(crate) fn fail(&self, error: String) {
        if let Ok(mut s) = self.0.0.lock() {
            s.error = error;
        }
        self.0.1.notify_all();
    }
}
// SAFETY: the versioned PM64 plugin negotiates FL64, keeps the callback block alive and joins
// all callbacks before releasing the retained Box<Pcm>. Count is frames in the negotiated layout.
pub(crate) unsafe extern "C" fn play(
    data: *mut std::ffi::c_void,
    samples: *const std::ffi::c_void,
    count: u32,
    pts: i64,
) {
    if data.is_null() || samples.is_null() {
        return;
    }
    let pcm = unsafe { &*data.cast::<Pcm>() };
    let result = (|| {
        let format = pcm.format()?.ok_or("Format DVD absent.")?;
        if count > 8192 {
            return Err("Bloc DVD trop volumineux.".into());
        }
        let samples = unsafe {
            std::slice::from_raw_parts(samples.cast::<f64>(), count as usize * format.channels())
        };
        pcm.native(samples, pts)
    })();
    if let Err(error) = result {
        pcm.fail(error);
    }
}
// SAFETY: userdata has the same retained lifetime as the audio callbacks above.
pub(crate) unsafe extern "C" fn pause(data: *mut std::ffi::c_void, _pts: i64) {
    if !data.is_null() {
        // Pause must cancel pending audio, even if a decoder block followed the host's clear.
        unsafe { &*data.cast::<Pcm>() }.discontinuity();
    }
}
// SAFETY: userdata has the same retained lifetime as the audio callbacks above.
pub(crate) unsafe extern "C" fn flush(data: *mut std::ffi::c_void, _pts: i64) {
    if !data.is_null() {
        let pcm = unsafe { &*data.cast::<Pcm>() };
        if let Err(error) = pcm.flush() {
            pcm.fail(error);
        }
    }
}
// SAFETY: drain uses the retained userdata and is joined before release, like play/flush.
pub(crate) unsafe extern "C" fn drain(data: *mut std::ffi::c_void) {
    if !data.is_null() {
        let pcm = unsafe { &*data.cast::<Pcm>() };
        if let Err(error) = pcm.drain() {
            pcm.fail(error);
        }
    }
}
// SAFETY: only the patched module starts with PM64 and supplies the additional 12-byte native
// format descriptor. An ordinary S16N libVLC module is refused before reading its smaller buffer.
pub(crate) unsafe extern "C" fn setup(
    data: *mut *mut std::ffi::c_void,
    format: *mut std::ffi::c_char,
    rate: *mut u32,
    channels: *mut u32,
) -> i32 {
    if data.is_null()
        || unsafe { *data }.is_null()
        || format.is_null()
        || rate.is_null()
        || channels.is_null()
    {
        return -1;
    }
    let pcm = unsafe { &*(*data).cast::<Pcm>() };
    if unsafe { std::slice::from_raw_parts(format.cast::<u8>(), 4) } != b"PM64" {
        pcm.fail("Le module DVD PCM64 est absent. Reconstruisez Phémios.".into());
        return -1;
    }
    let meta = unsafe { std::ptr::read_unaligned(format.add(4).cast::<[u32; 3]>()) };
    if let Err(error) = pcm.configure(unsafe { *rate }, meta[0], meta[1]) {
        pcm.fail(error);
        return -1;
    }
    if pcm
        .format()
        .ok()
        .flatten()
        .is_none_or(|f| f.channels() != unsafe { *channels } as usize)
    {
        return -1;
    }
    unsafe {
        std::ptr::copy_nonoverlapping(b"FL64".as_ptr().cast(), format, 4);
    }
    0
}
#[cfg(test)]
#[path = "audio_tests.rs"]
mod tests;
