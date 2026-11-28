//! Core Audio FFI only; sample processing belongs to aede-audio on the producer thread.
use phemios_core::playback::MediaSource;
use std::ffi::{c_char, c_double, c_long, c_void};
unsafe extern "C" {
    fn phemios_media_audio_available() -> bool;
    fn phemios_media_audio_start(
        error: *mut c_char,
        capacity: usize,
        rate: *mut c_double,
    ) -> *mut c_void;
    fn phemios_media_audio_read(
        handle: *mut c_void,
        samples: *mut c_double,
        frames: usize,
        error: *mut c_char,
        capacity: usize,
    ) -> c_long;
    fn phemios_media_audio_stop(handle: *mut c_void);
}
struct Capture {
    handle: usize,
    rate: u32,
}
fn failure(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
    let value = String::from_utf8_lossy(&bytes[..end]);
    if value.is_empty() {
        "Capture audio des médias indisponible.".into()
    } else {
        value.into_owned()
    }
}
pub(super) fn available() -> bool {
    // SAFETY: the native availability query has no arguments, allocation or audio side effect.
    unsafe { phemios_media_audio_available() }
}
impl Capture {
    fn create() -> Result<Self, String> {
        let mut error = [0u8; 1024];
        let mut rate = 0.;
        // SAFETY: buffers live through this synchronous call; success transfers one retained handle.
        let handle =
            unsafe { phemios_media_audio_start(error.as_mut_ptr().cast(), error.len(), &mut rate) };
        if handle.is_null() {
            return Err(failure(&error));
        }
        let capture = Self {
            handle: handle as usize,
            rate: rate as u32,
        };
        if !rate.is_finite() || rate.fract() != 0. || !(8000. ..=192000.).contains(&rate) {
            return Err("Horloge de capture des médias invalide.".into());
        }
        Ok(capture)
    }
}
pub(super) fn open() -> Result<Box<dyn MediaSource>, String> {
    Capture::create().map(|s| Box::new(s) as Box<dyn MediaSource>)
}
impl MediaSource for Capture {
    fn sample_rate(&self) -> u32 {
        self.rate
    }
    fn read(&mut self, frames: &mut [[f64; 2]]) -> Result<usize, String> {
        let mut error = [0u8; 1024];
        // SAFETY: complete stereo arrays are contiguous doubles; native code writes at most this capacity.
        // This worker exclusively owns the live handle and never hands it to the audio callback.
        let count = unsafe {
            phemios_media_audio_read(
                self.handle as *mut c_void,
                frames.as_mut_ptr().cast(),
                frames.len().min(8192),
                error.as_mut_ptr().cast(),
                error.len(),
            )
        };
        usize::try_from(count)
            .ok()
            .filter(|n| *n <= frames.len())
            .ok_or_else(|| failure(&error))
    }
    fn restart(&mut self) -> Result<(), String> {
        // Overlap the mute leases so resumed/changed media never escapes directly to the speakers.
        let next = Self::create()?;
        let old = std::mem::replace(self, next);
        drop(old);
        Ok(())
    }
}
impl Drop for Capture {
    fn drop(&mut self) {
        // SAFETY: this is the unique retained native handle; stop releases it exactly once.
        unsafe {
            phemios_media_audio_stop(self.handle as *mut c_void);
        }
    }
}
