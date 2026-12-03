//! Exact-login ownership for the native ALAC pull; no credentials cross the C ABI.
use super::*;
use phemios_core::playback::Player;
#[repr(C)]
#[derive(Default)]
pub(super) struct Info {
    rate: u32,
    channels: u32,
    mask: u32,
    frames: u32,
    epoch: u64,
    position: u64,
    offset_ns: i64,
    bits: u32,
}
pub(super) struct Input {
    pub(super) lease: phemios_core::airplay_pcm::Lease,
    player: Arc<Player>,
    owner: Mutex<Option<Owner>>,
    closed: AtomicBool,
    format: Mutex<Option<phemios_core::airplay_pcm::Format>>,
}
struct Owner {
    source: phemios_core::federation::Source,
    media: bool,
    selection: Arc<Mutex<phemios_core::federation::Source>>,
    session: Arc<Mutex<Option<phemios_core::network::Client>>>,
    generation: Arc<AtomicU64>,
    ticket: String,
    client: phemios_core::network::Client,
}
impl Owner {
    fn admit<T>(&self, work: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        let selected = self
            .selection
            .lock()
            .map_err(|_| "Source audio indisponible.")?;
        if !self.media && *selected != self.source {
            return Err("La source audio a changé. Relancez le partage TV.".into());
        }
        crate::sessions::with_current(
            &self.session,
            &self.generation,
            &self.ticket,
            &self.client,
            work,
        )
    }
}
impl Input {
    pub(super) fn begin(
        aede: &crate::aede::Aede,
        player: Arc<Player>,
        target: phemios_core::airplay_pcm::Target,
        receiver: Option<&crate::airplay_routes::Owner>,
    ) -> Result<Arc<Self>, String> {
        let media_scope = player.active_media_scope()?;
        let source = if let Some(scope) = &media_scope {
            crate::aede::source(scope.split_once(':').map(|v| v.0))?
        } else {
            *aede
                .playback_source
                .lock()
                .map_err(|_| "Source audio indisponible.")?
        };
        let state = aede.owner(source);
        let owner = Owner {
            source,
            media: media_scope.is_some(),
            selection: aede.playback_source.clone(),
            session: state.session.clone(),
            generation: state.generation.clone(),
            ticket: state.generation.load(Ordering::SeqCst).to_string(),
            client: crate::aede::client(state)?,
        };
        if let Some(receiver) = receiver {
            receiver.matches_pcm(owner.source, &owner.ticket, &owner.client)?;
        }
        let scope = format!("{}:{}", source.name(), owner.ticket);
        if media_scope.as_ref().is_some_and(|held| held != &scope) {
            return Err("La source des médias a changé. Relancez le partage TV.".into());
        }
        let lease =
            owner.admit(|| player.begin_presentation_pcm(owner.client.clone(), scope, target))?;
        Ok(Arc::new(Self {
            lease,
            player,
            owner: Mutex::new(Some(owner)),
            closed: AtomicBool::new(false),
            format: Mutex::new(None),
        }))
    }
    pub(super) fn close(&self) {
        if !self.closed.swap(true, Ordering::AcqRel) {
            self.lease.close();
            // Never reopen a successor account's player when an old share finishes asynchronously.
            let owner = self.owner.lock().ok().and_then(|mut owner| owner.take());
            let Some(owner) = owner else {
                return;
            };
            let _ = owner.admit(|| {
                if self.player.refresh_presentation_output().is_err() {
                    phemios_core::diagnostics::lifecycle("airplay_output_restore_failed");
                }
                Ok(())
            });
        }
    }
}
impl Drop for Input {
    fn drop(&mut self) {
        self.close();
    }
}
/// Native code owns one boxed Arc until its serial encoder queue has retired.
pub(super) extern "C" fn release(context: *mut c_void) {
    if !context.is_null() {
        // SAFETY: the native start contract returns this exact box once, after the final read.
        let held = unsafe { Box::from_raw(context.cast::<Arc<Input>>()) };
        held.close();
    }
}
pub(super) extern "C" fn read(
    context: *mut c_void,
    target: *mut i32,
    capacity: usize,
    info: *mut Info,
    error: *mut c_char,
    error_capacity: usize,
) -> bool {
    if context.is_null() || info.is_null() || capacity > 8192 || (capacity != 0 && target.is_null())
    {
        return false;
    }
    // SAFETY: the encoder retains this boxed Arc; the count is in complete eight-word frames.
    let input = unsafe { &*context.cast::<Arc<Input>>() };
    let result: Result<Info, String> = (|| {
        let owner = input
            .owner
            .lock()
            .map_err(|_| "Autorité du partage TV indisponible.")?;
        let owner = owner.as_ref().ok_or("Destination TV retirée.")?;
        owner.admit(|| {
            if input.closed.load(Ordering::Acquire) {
                return Err("Destination TV retirée.".into());
            }
            let frames = if capacity == 0 {
                &mut []
            } else {
                // SAFETY: C supplies capacity * eight writable i32 words for this synchronous call.
                unsafe { std::slice::from_raw_parts_mut(target.cast::<[i32; 8]>(), capacity) }
            };
            let mut observed = input.format.lock().map_err(|_| "Format TV indisponible.")?;
            let read = input
                .lease
                .read_format(frames, if capacity == 0 { None } else { *observed })?;
            if capacity == 0 {
                *observed = read.format;
            }
            let Some(format) = read.format else {
                return Ok(Info::default());
            };
            Ok(Info {
                rate: format.rate,
                channels: u32::from(format.channels),
                mask: format.mask,
                frames: read.frames as u32,
                epoch: read.epoch,
                position: read.position,
                offset_ns: read.offset_ns,
                bits: u32::from(format.bits),
            })
        })
    })();
    match result {
        Ok(value) => {
            unsafe {
                *info = value;
            }
            true
        }
        Err(message) => {
            if !error.is_null() && (1..=4096).contains(&error_capacity) {
                let mut count = message.len().min(error_capacity - 1);
                while !message.is_char_boundary(count) {
                    count -= 1;
                }
                // SAFETY: C provides this bounded writable error buffer; include one terminator.
                unsafe {
                    std::ptr::copy_nonoverlapping(message.as_ptr(), error.cast::<u8>(), count);
                    *error.add(count) = 0;
                }
            }
            false
        }
    }
}

#[cfg(test)]
#[path = "presentation_pcm_tests.rs"]
mod tests;
