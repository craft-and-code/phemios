//! Disposable real DVD -> private pipe -> shared DSP proof, without an account or audio device.
use aede_audio::{
    dsp::{ChannelLayout, PcmFormat},
    playback::NativeMediaProcessor,
};
use phemios_dvd::{Command, Format, Session, Source, SourceKind};
use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
struct Verifier {
    expected: Option<(u32, u32)>,
    processor: Option<(Format, NativeMediaProcessor)>,
    phase: Option<i64>,
    last_control: Instant,
    checked: u64,
    low_bits: u64,
    controlled_gaps: u64,
}
impl Verifier {
    fn control(&mut self) {
        self.phase = None;
        self.last_control = Instant::now();
    }
    fn push(&mut self, format: Format, frames: &[[f64; 8]]) -> Result<(), String> {
        if frames.is_empty() {
            return Ok(());
        }
        if self
            .processor
            .as_ref()
            .is_none_or(|(old, _)| old != &format)
        {
            let layout =
                ChannelLayout::from_mask(format.channel_mask).map_err(|e| e.to_string())?;
            let input =
                PcmFormat::with_layout(format.sample_rate, layout).map_err(|e| e.to_string())?;
            let output = if format.channels() == 1 {
                ChannelLayout::STEREO
            } else {
                layout
            };
            let mut processor = NativeMediaProcessor::new(input, output, Default::default(), 1.)?;
            // Pending output changes must not alter the actual decoded clock or words.
            let mut pending = aede_audio::playback::PlaybackProfile::default();
            pending.render.output_rate = Some(if format.sample_rate == 96000 {
                48000
            } else {
                96000
            });
            pending.effects.ceiling_db = Some(-3.);
            processor.update(pending)?;
            if processor.diagnostics().sample_rate != format.sample_rate
                || processor.diagnostics().limiter_latency_frames != 0
            {
                return Err("Pending output controls changed the active DVD format".into());
            }
            self.processor = Some((format, processor));
            self.phase = None;
        }
        let processed = self
            .processor
            .as_mut()
            .ok_or("Missing native DSP")?
            .1
            .push(frames, 1.)?;
        if processed.len() != frames.len() {
            return Err("Unexpected native DSP clock conversion".into());
        }
        for (source, output) in frames.iter().zip(processed) {
            let mut expected = *source;
            if format.channels() == 1 {
                expected[1] = source[0];
            }
            if output != expected {
                return Err("Native DSP changed unprocessed decoded words/speakers".into());
            }
            if self.expected != Some((format.sample_rate, format.channel_mask)) {
                continue;
            }
            // Each PCM24 frame encodes its own phase, so an explicit seek need not be sample-contiguous.
            let (base, shift, period, denominator) = if format.decoded_bits == 16 {
                (12, 10, 4096, 32768.)
            } else {
                (20, 16, 65536, 8_388_608.)
            };
            let first = (source[0] * denominator).round() as i64;
            let offset = first - (1 << base);
            if !(0..period).contains(&offset) {
                return Err(format!(
                    "Unexpected native source word in {format:?}: {first}"
                ));
            }
            if self.phase.is_none() {
                eprintln!(
                    "NATIVE_PCM_RUN format={format:?} first_offset={offset} checked={}",
                    self.checked
                );
            }
            if self.phase.is_some_and(|p| p != offset) {
                if self.last_control.elapsed() > Duration::from_millis(500) {
                    return Err(format!(
                        "Unexplained DVD PCM gap after {} frames: expected {:?}, got {offset}, format {format:?}",
                        self.checked, self.phase
                    ));
                }
                self.controlled_gaps += 1;
            }
            for (channel, sample) in source[..format.channels()].iter().enumerate() {
                let magnitude = (1 << base)
                    + ((channel as i64) << shift)
                    + (offset + channel as i64 * 31) % period;
                let word = if channel % 2 == 0 {
                    magnitude
                } else {
                    -magnitude
                };
                if *sample != word as f64 / denominator {
                    return Err(format!(
                        "DVD native PCM word changed on channel {channel}: {sample} vs {}",
                        word as f64 / denominator
                    ));
                }
                if word % 256 != 0 {
                    self.low_bits += 1;
                }
            }
            self.phase = Some((offset + 97) % period);
            self.checked += 1;
        }
        Ok(())
    }
}
fn main() -> Result<(), String> {
    let mut args = std::env::args_os().skip(1);
    let path = PathBuf::from(args.next().ok_or("Supply test DVD")?);
    let runtime = PathBuf::from(args.next().ok_or("Supply runtime")?);
    let reader = PathBuf::from(args.next().ok_or("Supply packaged reader")?);
    let rate = args
        .next()
        .map(|s| {
            s.to_string_lossy()
                .parse::<u32>()
                .map_err(|_| "Invalid rate")
        })
        .transpose()?;
    let mask = args
        .next()
        .map(|s| {
            s.to_string_lossy()
                .parse::<u32>()
                .map_err(|_| "Invalid mask")
        })
        .transpose()?;
    let (linear, switching, seeking) = match args.next() {
        None => (false, false, false),
        Some(mode) if mode == "linear" => (true, false, false),
        Some(mode) if mode == "switch" => (true, true, false),
        Some(mode) if mode == "seek" => (true, false, true),
        Some(_) => return Err("Unknown reader verification mode".into()),
    };
    if args.next().is_some() {
        return Err("Unexpected reader verification argument".into());
    }
    let mut verify = Verifier {
        expected: rate.zip(mask),
        processor: None,
        phase: None,
        last_control: Instant::now(),
        checked: 0,
        low_bits: 0,
        controlled_gaps: 0,
    };
    let source = Source::open(
        &path,
        if path.is_file() {
            SourceKind::Iso
        } else {
            SourceKind::Folder
        },
    )?;
    let admitted = Arc::new(AtomicBool::new(true));
    let watch = admitted.clone();
    let mut session = Session::spawn(
        reader,
        runtime,
        source,
        move || Ok(watch.load(Ordering::Acquire)),
        |_| {},
    )?;
    session.command(Command::Play)?;
    let deadline = Instant::now() + Duration::from_secs(if linear { 15 } else { 12 });
    let activated = Instant::now();
    let mut menu_activated = false;
    let (mut title, mut chapter, mut resumed) = (false, false, false);
    let (mut frames, mut resumed_frames) = (0, 0);
    let mut energy = 0.;
    let mut pcm = vec![[0.; 8]; 2048];
    let mut audio_switches = 0;
    let mut switch_at = 0;
    let mut seen_formats = [false; 2];
    let mut back_frames = 0;
    let mut seeks = 0;
    let mut seek_frames = 0;
    let mut confirmed_seeks = 0;
    let mut pending_seek: Option<(i64, Instant)> = None;
    while Instant::now() < deadline {
        let format = session.pcm.format()?;
        let n = if let Some(f) = format {
            session.pcm.read_epoch(f.epoch, &mut pcm)?
        } else {
            0
        };
        if let Some(format) = format {
            if switching {
                let first = format.sample_rate == 48000 && format.decoded_bits == 16;
                let second = format.sample_rate == 96000 && format.decoded_bits == 32;
                // The menu has ordinary silent 48 kHz audio, not the original LPCM words.
                verify.expected = (first || second).then_some((format.sample_rate, 3));
                seen_formats[0] |= first && n > 0;
                seen_formats[1] |= second && n > 0;
                if audio_switches == 2 && first {
                    back_frames += n;
                }
            }
            verify.push(format, &pcm[..n])?;
        }
        if n == 0
            && let Some(format) = format
            && session.pcm.ending(format.epoch)?
        {
            session.pcm.drained(format.epoch)?;
        }
        frames += n;
        if resumed {
            resumed_frames += n;
        }
        energy += pcm[..n]
            .iter()
            .map(|f| f.iter().map(|v| v.abs()).sum::<f64>())
            .sum::<f64>();
        let state = session.snapshot()?;
        title |= state.title > 0;
        if switching
            && title
            && audio_switches < 2
            && verify.checked - switch_at >= 9600
            && (audio_switches == 0 || format.is_some_and(|f| f.sample_rate == 96000))
        {
            let choices: Vec<_> = state.audios.iter().filter(|c| c.id >= 0).collect();
            if choices.len() == 2 {
                let id = choices[if audio_switches == 0 { 1 } else { 0 }].id;
                session.command(Command::Audio { id })?;
                verify.control();
                audio_switches += 1;
                switch_at = verify.checked;
            }
        }
        if let Some((target, at)) = pending_seek {
            if state.status == "playing" && (state.position_ms - target).abs() < 1200 && n > 0 {
                confirmed_seeks += 1;
                pending_seek = None;
            } else if at.elapsed() > Duration::from_secs(3) {
                return Err(format!(
                    "DVD seek did not reach {target} ms with playing PCM: {} at {} ms",
                    state.status, state.position_ms
                ));
            }
        }
        if seeking && title && seeks < 3 && pending_seek.is_none() && frames - seek_frames >= 9600 {
            let position_ms = [5000, 1000, 7000][seeks];
            eprintln!("DVD_SEEK attempt={} position_ms={position_ms}", seeks + 1);
            session.command(Command::Pause)?;
            session.command(Command::Seek { position_ms })?;
            session.command(Command::Play)?;
            verify.control();
            seek_frames = frames;
            pending_seek = Some((position_ms, Instant::now()));
            seeks += 1;
        }
        if seeking && confirmed_seeks == 3 && frames - seek_frames >= 9600 && !resumed {
            let position = state.position_ms;
            session.command(Command::Pause)?;
            let until = Instant::now() + Duration::from_secs(2);
            while session.snapshot()?.status != "paused" {
                if Instant::now() >= until {
                    return Err("DVD did not confirm Pause after seeking".into());
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            std::thread::sleep(Duration::from_millis(250));
            let paused = session.snapshot()?;
            if !paused.error.is_empty()
                || (paused.position_ms - position).abs() > 1200
                || session.pcm.read(&mut pcm)? != 0
            {
                return Err("Paused DVD changed position, leaked PCM or reported an error".into());
            }
            session.command(Command::Play)?;
            verify.control();
            resumed = true;
        }
        if !linear && title && !chapter && state.chapters >= 3 {
            session.command(Command::Chapter { index: 1 })?;
            verify.control();
            chapter = true;
        }
        if !title
            && !menu_activated
            && state.titles > 1
            && activated.elapsed() > Duration::from_millis(750)
        {
            session.command(Command::Navigate { direction: 0 })?;
            verify.control();
            menu_activated = true;
        }
        if state.status == "error" {
            return Err(state.error);
        }
        if !linear && title && chapter && frames > 60_000 && !resumed {
            admitted.store(false, Ordering::Release);
            let until = Instant::now() + Duration::from_secs(3);
            while session.snapshot()?.status != "paused" {
                if Instant::now() > until {
                    return Err("Retired output did not pause DVD".into());
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            std::thread::sleep(Duration::from_millis(100));
            if session.pcm.read(&mut pcm)? != 0 {
                return Err("Retired DVD leaked PCM".into());
            }
            admitted.store(true, Ordering::Release);
            session.command(Command::Play)?;
            verify.control();
            resumed = true;
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    let state = session.snapshot()?;
    println!(
        "DVD_READER_CHECK frames={frames} energy={energy} displayed={} menu={title} chapter={chapter} resumed_frames={resumed_frames} checked_source_pcm={} low_bits={} controlled_gaps={} audio_switches={audio_switches} back_frames={back_frames} seeks={seeks} confirmed_seeks={confirmed_seeks}",
        state.displayed_pictures, verify.checked, verify.low_bits, verify.controlled_gaps
    );
    session.command(Command::Pause)?;
    session.close()?;
    if frames < 4800
        || energy <= 0.
        || state.displayed_pictures == 0
        || !title
        || (!linear && (!chapter || resumed_frames < 4800))
    {
        return Err("DVD menu, chapter, PCM and rendered video not confirmed".into());
    }
    if rate.is_some() && (verify.checked < 4800 || verify.low_bits == 0) {
        return Err("Native source PCM not confirmed".into());
    }
    if switching
        && (audio_switches != 2 || !seen_formats.iter().all(|seen| *seen) || back_frames < 9600)
    {
        return Err(
            "Both native audio formats and return to the original stream were not confirmed".into(),
        );
    }
    if seeking && (confirmed_seeks != 3 || !resumed || resumed_frames < 9600) {
        return Err("DVD seeking and subsequent pause/resume did not restore decoded PCM".into());
    }
    if linear && !switching && !seeking && rate.is_some_and(|r| verify.checked != u64::from(r) * 10)
    {
        return Err("Native DVD source frame count changed".into());
    }
    Ok(())
}
