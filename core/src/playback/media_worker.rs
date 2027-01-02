//! Capture/optical decoding and float64 DSP stay off the real-time output callback.
use super::*;
pub(super) struct Worker {
    pub revision: u64,
    pub stop: Arc<AtomicBool>,
    pub suspend: Arc<AtomicBool>,
    pub attempt: Arc<AtomicU64>,
    pub gate: Arc<Mutex<()>>,
    pub level: Arc<AtomicU64>,
    pub selection: Arc<Mutex<MediaConfiguration>>,
    pub status: Arc<Mutex<MediaStatus>>,
}
enum Processor {
    Stereo(Box<MediaProcessor>),
    Native(Box<NativeMediaProcessor>),
}
impl Processor {
    fn active_profile(&self) -> PlaybackProfile {
        match self {
            Self::Native(p) => p.active_profile(),
            Self::Stereo(p) => p.active_profile(),
        }
    }
    fn diagnostics(&self) -> aede_audio::dsp::effects::DspDiagnostics {
        match self {
            Self::Native(p) => p.diagnostics(),
            Self::Stereo(p) => p.diagnostics(),
        }
    }
    fn push(
        &mut self,
        bus: &[[f64; 8]],
        stereo: &[[f64; 2]],
        volume: f64,
    ) -> Result<Vec<[f64; 8]>, String> {
        match self {
            Self::Native(p) => p.push(bus, volume),
            Self::Stereo(p) => Ok(p
                .push(stereo, volume)?
                .into_iter()
                .map(|f| [f[0], f[1], 0., 0., 0., 0., 0., 0.])
                .collect()),
        }
    }
    fn finish(&mut self, volume: f64) -> Result<Vec<[f64; 8]>, String> {
        match self {
            Self::Native(p) => p.finish(volume),
            Self::Stereo(_) => Ok(Vec::new()),
        }
    }
    fn update(&mut self, p: PlaybackProfile) -> Result<(), String> {
        match self {
            Self::Native(s) => s.update(p),
            Self::Stereo(s) => s.update(p),
        }
    }
}
struct Active {
    output: Output,
    processor: Processor,
    input: MediaFormat,
    profile_token: Arc<()>,
    input_bits: Option<u16>,
    policy: String,
    frames: Vec<[f64; 8]>,
    cursor: usize,
    sent: u64,
    ending: bool,
    acknowledged: bool,
}
impl Worker {
    fn publish(&self, work: impl FnOnce(&mut MediaStatus)) {
        if let Ok(mut s) = self.status.lock() {
            work(&mut s);
        }
    }
    fn output(
        &self,
        selected: &MediaConfiguration,
        source: &dyn MediaSource,
        format: MediaFormat,
    ) -> Result<(Output, PlaybackProfile), String> {
        admit(&selected.policy, &selected.device)?;
        let profile = if selected.policy == "without-effects" {
            PlaybackProfile::default()
        } else {
            selected.profile.clone()
        };
        #[cfg(target_os = "macos")]
        let signals = {
            let mut signals = Signals::with_volume(self.level.clone());
            signals.airplay = selected.airplay.clone();
            signals
        };
        #[cfg(not(target_os = "macos"))]
        let signals = Signals::with_volume(self.level.clone());
        let signals = Arc::new(signals);
        let output = if source.native_format() {
            let rate = format.pcm.sample_rate();
            let mut render = profile.render;
            if render.output_rate.is_some_and(|r| r != rate) {
                return Err(
                    "La fréquence de sortie demandée ne correspond pas à la source optique.".into(),
                );
            }
            render.output_rate = Some(rate);
            let output = Output::open_speakers(
                &selected.device,
                signals.clone(),
                Some(rate),
                render,
                format.pcm.channels(),
                true,
                source.minimum_output_bits(),
                source.allow_stereo_downmix(),
            )?;
            if (!source.allow_stereo_downmix()
                && output.channels < usize::from(format.pcm.channels()))
                || output.sample_bits < source.minimum_output_bits()
            {
                return Err(
                    "La sortie ne conserve pas tous les canaux ou la précision du disque.".into(),
                );
            }
            output
        } else {
            Output::open_profile(
                &selected.device,
                signals.clone(),
                Some(format.pcm.sample_rate()),
                profile.render,
                true,
            )?
        };
        output.admit_presentation_precision(
            if source.native_format() {
                format.pcm.layout()
            } else {
                ChannelLayout::STEREO
            },
            (source.minimum_output_bits() > 0).then_some(source.minimum_output_bits()),
        )?;
        output.processed_pcm();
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
        let mut input = vec![[0.; 8]; 8192];
        let mut stereo = vec![[0.; 2]; 8192];
        let mut attempt = 0;
        let mut failed = false;
        while !self.stop.load(Ordering::Acquire) {
            let result = (|| -> Result<(), String> {
                current()?;
                let requested = self.attempt.load(Ordering::Acquire);
                let format = source.as_ref().map(|s| s.format()).transpose()?.flatten();
                let changed = active.as_ref().is_some_and(|a| Some(a.input) != format);
                if self.suspend.load(Ordering::Acquire) || requested != attempt || changed {
                    if let Some(old) = active.take() {
                        old.output.freeze()?;
                    }
                    self.publish(|s| {
                        s.ready = false;
                        s.suspended = true;
                        s.chain = None;
                    });
                }
                if self.suspend.load(Ordering::Acquire) || (failed && requested == attempt) {
                    let _gate = self
                        .gate
                        .lock()
                        .map_err(|_| "Sortie des médias indisponible.")?;
                    if let Some(source) = source.as_mut()
                        && let Some(format) = source.format()?
                    {
                        let _ = source.read_bus(format, &mut input, &mut stereo);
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
                    let restarting = requested != attempt;
                    attempt = self.attempt.load(Ordering::Acquire);
                    if source.is_none() {
                        source = Some(open()?);
                    } else if restarting && let Some(s) = source.as_mut() {
                        s.restart()?;
                    }
                    let source = source.as_mut().ok_or("Capture audio indisponible.")?;
                    let Some(format) = source.format()? else {
                        self.publish(|s| {
                            s.ready = false;
                            s.suspended = false;
                        });
                        return Ok(());
                    };
                    let selected = self
                        .selection
                        .lock()
                        .map_err(|_| "Profil DSP indisponible.")?
                        .clone();
                    let opened = self.output(&selected, source.as_ref(), format);
                    if source.format()? != Some(format) {
                        // An obsolete format, including its opening error, cannot retire its successor.
                        return Ok(());
                    }
                    let (output, profile) = opened?;
                    let volume = f64::from_bits(self.level.load(Ordering::Relaxed));
                    let processor = if source.native_format() {
                        let layout = layout::output(
                            format.pcm,
                            output.channels,
                            source.allow_stereo_downmix(),
                        )?;
                        let native = if format.pcm.channels() > 2 && layout == ChannelLayout::STEREO
                        {
                            NativeMediaProcessor::with_stereo_downmix(
                                format.pcm,
                                profile.clone(),
                                volume,
                            )?
                        } else {
                            NativeMediaProcessor::new(format.pcm, layout, profile.clone(), volume)?
                        };
                        Processor::Native(Box::new(native))
                    } else {
                        Processor::Stereo(Box::new(MediaProcessor::new(
                            format.pcm.sample_rate(),
                            output.rate,
                            profile.clone(),
                            volume,
                        )?))
                    };
                    current()?;
                    if self.stop.load(Ordering::Acquire)
                        || self.suspend.load(Ordering::Acquire)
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
                        let n = source.read_bus(format, &mut input, &mut stereo)?;
                        if n > input.len() {
                            return Err("Bloc audio trop volumineux.".into());
                        }
                        if n > 0 || source.native_format() {
                            break n;
                        }
                        if Instant::now() > deadline {
                            return Err("Aucun PCM reçu du lecteur intégré. Vérifiez sa capture audio puis relancez la lecture.".into());
                        }
                        std::thread::sleep(Duration::from_millis(5));
                    };
                    let mut processor = processor;
                    let frames = processor.push(&input[..count], &stereo[..count], volume)?;
                    self.publish(|s| {
                        s.ready = count > 0;
                        s.suspended = false;
                        s.error.clear();
                        s.input_rate = format.pcm.sample_rate();
                        s.output_rate = output.rate;
                        s.source_epoch = format.epoch;
                        s.input_channels = format.pcm.channels();
                        s.output_channels = output.channels as u16;
                        s.output_bits = output.sample_bits;
                        s.stereo_downmix =
                            s.input_channels > 2 && processor.diagnostics().output_channels == 2;
                        s.processed_frames = s.processed_frames.saturating_add(count as u64);
                    });
                    active = Some(Active {
                        output,
                        processor,
                        input: format,
                        profile_token: selected.token,
                        input_bits: (source.minimum_output_bits() > 0)
                            .then_some(source.minimum_output_bits()),
                        policy: selected.policy,
                        frames,
                        cursor: 0,
                        sent: 0,
                        ending: false,
                        acknowledged: false,
                    });
                    failed = false;
                }
                let renderer = active.as_mut().ok_or("Sortie des médias indisponible.")?;
                if renderer.output.failed.load(Ordering::Acquire) {
                    return Err("La sortie audio des médias a été interrompue.".into());
                }
                if !renderer.acknowledged
                    && self
                        .status
                        .lock()
                        .map_err(|_| "État des médias indisponible.")?
                        .chain
                        .as_ref()
                        .is_none_or(|c| c.at.elapsed() >= Duration::from_millis(250))
                {
                    let chain = super::super::chain::Observed::pcm(
                        format!("media/{}/{attempt}/{}", self.revision, renderer.input.epoch),
                        "media",
                        renderer.output.chain_endpoint(),
                        renderer.input.pcm,
                        renderer.input_bits,
                        &renderer.policy,
                        renderer.processor.active_profile(),
                        f64::from_bits(self.level.load(Ordering::Relaxed)),
                        Some(renderer.processor.diagnostics()),
                    );
                    self.publish(|s| super::super::chain::Observed::replace(&mut s.chain, chain));
                }
                if renderer.cursor == renderer.frames.len() {
                    if renderer.ending {
                        if !renderer.acknowledged
                            && renderer.output.consumed.load(Ordering::Acquire) >= renderer.sent
                        {
                            source
                                .as_mut()
                                .ok_or("Source audio indisponible.")?
                                .drained(renderer.input)?;
                            renderer.acknowledged = true;
                            self.publish(|s| s.chain = None);
                        }
                        return Ok(());
                    }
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
                            .read_bus(renderer.input, &mut input, &mut stereo)?
                    };
                    if count > input.len() {
                        return Err("Bloc audio trop volumineux.".into());
                    }
                    if count == 0 {
                        if !source
                            .as_ref()
                            .ok_or("Source audio indisponible.")?
                            .ending(renderer.input)?
                        {
                            return Ok(());
                        }
                        renderer.frames = renderer
                            .processor
                            .finish(f64::from_bits(self.level.load(Ordering::Relaxed)))?;
                        renderer.cursor = 0;
                        renderer.ending = true;
                    } else {
                        let next = {
                            let selected = self
                                .selection
                                .lock()
                                .map_err(|_| "Profil DSP indisponible.")?;
                            (!Arc::ptr_eq(&selected.token, &renderer.profile_token))
                                .then(|| selected.clone())
                        };
                        if let Some(next) = next {
                            renderer
                                .processor
                                .update(if next.policy == "without-effects" {
                                    PlaybackProfile::default()
                                } else {
                                    next.profile.clone()
                                })?;
                            renderer.output.processed_pcm();
                            renderer.profile_token = next.token;
                        }
                        let volume = f64::from_bits(self.level.load(Ordering::Relaxed));
                        renderer.frames =
                            renderer
                                .processor
                                .push(&input[..count], &stereo[..count], volume)?;
                        renderer.cursor = 0;
                        self.publish(|s| {
                            s.ready = true;
                            s.processed_frames = s.processed_frames.saturating_add(count as u64);
                        });
                    }
                }
                renderer.output.update_live_lead(false, false);
                let slots = renderer
                    .output
                    .render_slots()
                    .min(renderer.frames.len() - renderer.cursor);
                for frame in &renderer.frames[renderer.cursor..renderer.cursor + slots] {
                    renderer
                        .output
                        .producer
                        .push(*frame)
                        .map_err(|_| "Réserve audio des médias saturée.")?;
                }
                renderer.cursor += slots;
                renderer.sent += slots as u64;
                if renderer.ending && renderer.cursor == renderer.frames.len() {
                    renderer.output.finish();
                }
                Ok(())
            })();
            if let Err(error) = result {
                #[cfg(target_os = "macos")]
                if let Ok(selected) = self.selection.lock()
                    && let Some(destination) = crate::airplay_pcm::current(&selected.airplay)
                {
                    destination.fail(&error);
                }
                if let Some(old) = active.take() {
                    let _ = old.output.freeze();
                }
                self.publish(|s| {
                    s.ready = false;
                    s.suspended = true;
                    s.error = error;
                    s.chain = None;
                });
                failed = true;
            }
            std::thread::sleep(Duration::from_millis(if active.is_some() { 2 } else { 20 }));
        }
        if let Some(old) = active {
            let _ = old.output.freeze();
        }
    }
}
