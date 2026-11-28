//! Capture, source conversion and filters run off the real-time device callback.
use super::*;
pub(super) struct Worker {
    pub stop: Arc<AtomicBool>,
    pub suspend: Arc<AtomicBool>,
    pub attempt: Arc<AtomicU64>,
    pub gate: Arc<Mutex<()>>,
    pub level: Arc<AtomicU64>,
    pub selection: Arc<Mutex<MediaConfiguration>>,
    pub status: Arc<Mutex<MediaStatus>>,
}
struct Active {
    output: Output,
    processor: MediaProcessor,
    profile_token: Arc<()>,
    frames: Vec<[f64; 2]>,
    cursor: usize,
}
impl Worker {
    fn publish(&self, work: impl FnOnce(&mut MediaStatus)) {
        if let Ok(mut state) = self.status.lock() {
            work(&mut state);
        }
    }
    fn output(&self, selected: &MediaConfiguration) -> Result<(Output, PlaybackProfile), String> {
        admit(&selected.policy, &selected.device)?;
        let profile = if selected.policy == "without-effects" {
            PlaybackProfile::default()
        } else {
            selected.profile.clone()
        };
        let signals = Arc::new(Signals::default());
        let output = Output::open_profile(
            &selected.device,
            signals.clone(),
            None,
            profile.render,
            true,
        )?;
        signals.processed.store(true, Ordering::Release);
        signals.short_prefill.store(true, Ordering::Release);
        signals.paused.store(false, Ordering::Release);
        Ok((output, profile))
    }
    pub fn run(
        self,
        mut open: impl FnMut() -> Result<Box<dyn MediaSource>, String>,
        current: impl Fn() -> Result<(), String>,
    ) {
        let mut source: Option<Box<dyn MediaSource>> = None;
        let mut active: Option<Active> = None;
        let mut input = vec![[0.; 2]; 8192];
        let mut attempt = 0;
        let mut failed = false;
        while !self.stop.load(Ordering::Acquire) {
            let result = (|| -> Result<(), String> {
                current()?;
                let requested = self.attempt.load(Ordering::Acquire);
                if self.suspend.load(Ordering::Acquire) || requested != attempt {
                    if let Some(output) = active.take() {
                        output.output.freeze()?;
                    }
                    self.publish(|s| {
                        s.ready = false;
                        s.suspended = true;
                    });
                }
                if self.suspend.load(Ordering::Acquire) || (failed && requested == attempt) {
                    let _gate = self
                        .gate
                        .lock()
                        .map_err(|_| "Sortie des médias indisponible.")?;
                    if (self.suspend.load(Ordering::Acquire)
                        || (failed && self.attempt.load(Ordering::Acquire) == attempt))
                        && let Some(source) = source.as_mut()
                    {
                        let _ = source.read(&mut input);
                    }
                    return Ok(());
                }
                if active.is_none() {
                    let _gate = self
                        .gate
                        .lock()
                        .map_err(|_| "Sortie des médias indisponible.")?;
                    if self.suspend.load(Ordering::Acquire) {
                        return Ok(());
                    }
                    self.publish(|s| s.suspended = false);
                    // A start may have arrived while this constructor waited for the gate.
                    attempt = self.attempt.load(Ordering::Acquire);
                    let selected = self
                        .selection
                        .lock()
                        .map_err(|_| "Sortie des médias indisponible.")?
                        .clone();
                    let (output, profile) = self.output(&selected)?;
                    current()?;
                    if source.is_none() {
                        source = Some(open()?);
                    } else if let Some(source) = source.as_mut() {
                        source.restart()?;
                    }
                    let rate = source
                        .as_ref()
                        .ok_or("Capture audio indisponible.")?
                        .sample_rate();
                    let volume = f64::from_bits(self.level.load(Ordering::Relaxed));
                    let processor =
                        MediaProcessor::new(rate, output.rate, profile.clone(), volume)?;
                    current()?;
                    if self.suspend.load(Ordering::Acquire)
                        || self.attempt.load(Ordering::Acquire) != attempt
                    {
                        return Ok(());
                    }
                    let deadline = Instant::now() + Duration::from_secs(3);
                    let count = loop {
                        current()?;
                        if self.stop.load(Ordering::Acquire)
                            || self.suspend.load(Ordering::Acquire)
                            || self.attempt.load(Ordering::Acquire) != attempt
                        {
                            return Ok(());
                        }
                        let count = source
                            .as_mut()
                            .ok_or("Capture audio indisponible.")?
                            .read(&mut input)?;
                        if count > input.len() {
                            return Err("Bloc de capture trop volumineux.".into());
                        }
                        if count > 0 {
                            break count;
                        }
                        if Instant::now() >= deadline {
                            return Err("Aucun PCM reçu du lecteur intégré. Vérifiez sa capture audio puis relancez la lecture.".into());
                        }
                        std::thread::sleep(Duration::from_millis(5));
                    };
                    let mut processor = processor;
                    let frames = processor.push(&input[..count], volume)?;
                    self.publish(|s| {
                        s.ready = true;
                        s.suspended = false;
                        s.error.clear();
                        s.input_rate = rate;
                        s.output_rate = output.rate;
                    });
                    active = Some(Active {
                        output,
                        processor,
                        profile_token: selected.token,
                        frames,
                        cursor: 0,
                    });
                    failed = false;
                }
                let renderer = active.as_mut().ok_or("Sortie des médias indisponible.")?;
                if renderer.output.failed.load(Ordering::Acquire) {
                    return Err("La sortie audio des médias a été interrompue.".into());
                }
                if renderer.cursor == renderer.frames.len() {
                    let count = {
                        let _gate = self
                            .gate
                            .lock()
                            .map_err(|_| "Sortie des médias indisponible.")?;
                        if self.stop.load(Ordering::Acquire)
                            || self.suspend.load(Ordering::Acquire)
                            || self.attempt.load(Ordering::Acquire) != attempt
                        {
                            return Ok(());
                        }
                        source
                            .as_mut()
                            .ok_or("Capture audio indisponible.")?
                            .read(&mut input)?
                    };
                    if count > input.len() {
                        return Err("Capture audio trop volumineuse.".into());
                    }
                    if count == 0 {
                        return Ok(());
                    }
                    let changed = {
                        let selected = self
                            .selection
                            .lock()
                            .map_err(|_| "Profil DSP des médias indisponible.")?;
                        (!Arc::ptr_eq(&selected.token, &renderer.profile_token))
                            .then(|| selected.clone())
                    };
                    if let Some(selected) = changed {
                        let next = if selected.policy == "without-effects" {
                            PlaybackProfile::default()
                        } else {
                            selected.profile
                        };
                        renderer.processor.update(next)?;
                        renderer.profile_token = selected.token;
                    }
                    let volume = f64::from_bits(self.level.load(Ordering::Relaxed));
                    renderer.frames = renderer.processor.push(&input[..count], volume)?;
                    renderer.cursor = 0;
                    self.publish(|s| {
                        s.processed_frames = s.processed_frames.saturating_add(count as u64)
                    });
                }
                let slots = renderer
                    .output
                    .render_slots()
                    .min(renderer.frames.len() - renderer.cursor);
                for frame in &renderer.frames[renderer.cursor..renderer.cursor + slots] {
                    let mut bus = [0.; 8];
                    bus[..2].copy_from_slice(frame);
                    renderer
                        .output
                        .producer
                        .push(bus)
                        .map_err(|_| "Réserve audio des médias saturée.".to_string())?;
                }
                renderer.cursor += slots;
                Ok(())
            })();
            if let Err(error) = result {
                if let Some(output) = active.take() {
                    let _ = output.output.freeze();
                }
                // Retain the capture's local suppression on failure until the owner pauses/releases it.
                self.publish(|s| {
                    s.ready = false;
                    s.suspended = true;
                    s.error = error;
                });
                failed = true;
            }
            std::thread::sleep(Duration::from_millis(if active.is_some() { 2 } else { 20 }));
        }
        if let Some(output) = active {
            let _ = output.output.freeze();
        }
    }
}
