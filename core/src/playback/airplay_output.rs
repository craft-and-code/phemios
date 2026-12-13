//! Clocked PCM destination before the Mac device, preserving the admitted source format.
use super::*;
use std::{
    thread::JoinHandle,
    time::{Duration, Instant},
};
pub(super) struct Stream {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}
impl Stream {
    pub(super) fn pause(&self) -> Result<(), String> {
        self.stop.store(true, Ordering::Release);
        Ok(())
    }
}
impl Drop for Stream {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}
pub(super) fn open(
    destination: Arc<crate::airplay_pcm::Destination>,
    signals: Arc<Signals>,
    rate: Option<u32>,
    settings: &aede_audio::playback::RenderSettings,
    channels: u16,
    live_dsp: bool,
    minimum_bits: u16,
) -> Result<Output, String> {
    let rate = rate
        .filter(|r| (8000..=384000).contains(r))
        .ok_or("La fréquence native de la source est nécessaire pour le partage TV.")?;
    if !(1..=8).contains(&channels) || minimum_bits > 32 {
        return Err("Le partage TV ne conserve pas ce format PCM sans conversion.".into());
    }
    // Shared mono processing uses two internal lanes; its admitted wire mask remains mono.
    let channels = usize::from(channels.max(2));
    let capacity_frames = settings.buffer_frames(rate)?;
    let preparation_frames = if live_dsp {
        filter_preparation_frames(rate, channels, settings.transport_window_ms())
    } else {
        0
    };
    let (producer, mut ring) = RingBuffer::new(capacity_frames.max(preparation_frames));
    signals
        .admitted_capacity
        .store(capacity_frames, Ordering::Release);
    let consumed = Arc::new(AtomicU64::new(0));
    let failed = Arc::new(AtomicBool::new(false));
    let reset = Arc::new(super::super::transport::Reset::default());
    let mut transport =
        segment_transport(rate, reset.clone(), signals.ramp_ms.load(Ordering::Acquire))?
            .with_reserve_frames(settings.prefill_frames(rate)?)?;
    let quiescence = Arc::new(transition::Quiescence::default());
    let mask = Arc::new(AtomicU32::new(0));
    let bits = Arc::new(AtomicU16::new(32));
    let stop = Arc::new(AtomicBool::new(false));
    let (quiet, count, failure, state, selected, cancelled) = (
        quiescence.clone(),
        consumed.clone(),
        failed.clone(),
        signals.clone(),
        mask.clone(),
        stop.clone(),
    );
    let precision = bits.clone();
    let thread = std::thread::spawn(move || {
        let mut spectrum = super::super::spectrum::Spectrum::new(rate);
        let block = (rate / 100).max(1) as usize;
        let mut samples = vec![0_i32; block * channels];
        let mut samples24 = vec![<cpal::I24 as cpal::Sample>::EQUILIBRIUM; block * channels];
        let mut frames = vec![[0_i32; 8]; block];
        let mut sender = crate::airplay_pcm::Sender::new(destination.clone(), rate as usize * 2);
        let period = Duration::from_secs_f64(block as f64 / f64::from(rate));
        let mut next = Instant::now();
        let mut admitted = false;
        while !cancelled.load(Ordering::Acquire) {
            let selected_mask = selected.load(Ordering::Acquire);
            if selected_mask != 0 && !admitted {
                if sender
                    .admit(crate::airplay_pcm::Format {
                        rate,
                        channels: selected_mask.count_ones() as u16,
                        mask: selected_mask,
                        bits: precision.load(Ordering::Acquire),
                    })
                    .is_err()
                {
                    failure.store(true, Ordering::Release);
                    break;
                }
                admitted = true;
                next = Instant::now();
            }
            if admitted {
                let rendered = if precision.load(Ordering::Acquire) == 24 {
                    let rendered = render(
                        &mut samples24,
                        channels,
                        &mut ring,
                        &state,
                        &count,
                        &mut spectrum,
                        &mut transport,
                    );
                    for (word, sample) in samples.iter_mut().zip(&samples24) {
                        *word = sample.inner() << 8;
                    }
                    rendered
                } else {
                    render(
                        &mut samples,
                        channels,
                        &mut ring,
                        &state,
                        &count,
                        &mut spectrum,
                        &mut transport,
                    )
                };
                quiet.observe(
                    quiet.elapsed(),
                    rendered,
                    state.paused.load(Ordering::Acquire),
                    Duration::ZERO,
                    period,
                );
                for (frame, sample) in frames.iter_mut().zip(samples.chunks_exact(channels)) {
                    frame[..channels].copy_from_slice(sample);
                }
                match sender.write_clocked(&frames, &cancelled) {
                    Ok(blocked) => next += blocked,
                    Err(_) if destination.active() => {
                        if !cancelled.load(Ordering::Acquire) {
                            failure.store(true, Ordering::Release);
                        }
                        break;
                    }
                    // The retired destination can no longer read PCM, but the actor
                    // still needs to finish the stop ramp before releasing the output.
                    Err(_) => {}
                }
            } else {
                quiet.observe(
                    quiet.elapsed(),
                    transition::Rendered {
                        audio: false,
                        silent_tail: true,
                    },
                    true,
                    Duration::ZERO,
                    period,
                );
            }
            next += period;
            if let Some(delay) = next.checked_duration_since(Instant::now()) {
                std::thread::sleep(delay);
            } else if next.elapsed() > Duration::from_secs(1) {
                failure.store(true, Ordering::Release);
                break;
            }
        }
    });
    Ok(Output {
        diagnostic_revision: signals.next_output.fetch_add(1, Ordering::Relaxed),
        channels,
        sample_bits: 32,
        sample_format: None,
        capacity_frames,
        render_ahead: capacity_frames,
        preparation_frames,
        rate,
        producer,
        consumed,
        failed,
        reset,
        signals,
        quiescence,
        eof_silence: Duration::ZERO,
        frozen: std::cell::Cell::new(false),
        airplay_mask: Some(mask),
        airplay_bits: Some(bits),
        _stream: Backend::AirPlay(Stream {
            stop,
            thread: Some(thread),
        }),
    })
}

#[cfg(test)]
#[path = "airplay_output_tests.rs"]
mod tests;
