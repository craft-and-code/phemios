//! Disposable real Blu-ray folder -> private pipe proof, without an account or audio device.
//! Usage: bluray_check FOLDER LIBVLC READER
use phemios_dvd::{Command, Session, Snapshot, Source, SourceKind};
use std::{
    path::PathBuf,
    time::{Duration, Instant},
};
struct Check {
    session: Session,
    frames: usize,
    heard: bool,
}
impl Check {
    /// Consume PCM like an audio output until `reached`, or report the last state.
    fn until(
        &mut self,
        what: &str,
        seconds: u64,
        reached: impl Fn(&Snapshot, usize) -> bool,
    ) -> Result<Snapshot, String> {
        let deadline = Instant::now() + Duration::from_secs(seconds);
        let mut pcm = vec![[0.; 8]; 2048];
        self.frames = 0;
        self.heard = false;
        loop {
            if let Some(format) = self.session.pcm.format()? {
                let count = self.session.pcm.read_epoch(format.epoch, &mut pcm)?;
                self.frames += count;
                self.heard |= pcm[..count].iter().flatten().any(|v| *v != 0.);
                if count == 0 && self.session.pcm.ending(format.epoch)? {
                    self.session.pcm.drained(format.epoch)?;
                }
            }
            let state = self.session.snapshot()?;
            if state.status == "error" {
                return Err(format!("{what}: {}", state.error));
            }
            let done = reached(&state, self.frames);
            if done || Instant::now() > deadline {
                println!(
                    "{} {what}: {} title={} chapter={}/{} at={} of {} audio={:#x} subtitle={} pictures={} frames={} heard={} format={:?}",
                    if done { "ok" } else { "FAILED" },
                    state.status,
                    state.title,
                    state.chapter,
                    state.chapters,
                    state.position_ms,
                    state.duration_ms,
                    state.audio,
                    state.subtitle,
                    state.displayed_pictures,
                    self.frames,
                    self.heard,
                    state
                        .audio_format
                        .map(|f| (f.sample_rate, f.channels(), f.decoded_bits)),
                );
                return if done { Ok(state) } else { Err(what.into()) };
            }
            std::thread::sleep(Duration::from_millis(1));
        }
    }
}
fn near(position: i64) -> impl Fn(&Snapshot, usize) -> bool {
    move |s, frames| {
        s.status == "playing"
            && (position..position + 6000).contains(&s.position_ms)
            && frames > 24_000
    }
}
fn main() -> Result<(), String> {
    let mut args = std::env::args_os().skip(1).map(PathBuf::from);
    let mut next = || args.next().ok_or("bluray_check FOLDER LIBVLC READER");
    let source = Source::open(&next()?, SourceKind::Bluray)?;
    let (runtime, reader) = (next()?, next()?);
    let opened = Snapshot::unopened(&source);
    println!(
        "programmes={:?} unreadable={}",
        opened.programmes, opened.unreadable
    );
    println!(
        "audio={:?}\nsubtitles={:?}",
        opened.audios, opened.subtitles
    );
    let mut check = Check {
        session: Session::spawn(reader, runtime, source, || Ok(true), |_| {})?,
        frames: 0,
        heard: false,
    };
    check.session.command(Command::Play)?;
    check.until("play", 12, |s, f| s.displayed_pictures > 10 && f > 48_000)?;
    for choice in &opened.audios {
        check.session.command(Command::Audio { id: choice.id })?;
        let id = choice.id;
        check.until(&format!("audio {}", choice.label), 12, move |s, f| {
            s.audio == id && f > 48_000
        })?;
    }
    if let Some(choice) = opened.subtitles.get(1) {
        check.session.command(Command::Subtitle { id: choice.id })?;
        let id = choice.id;
        check.until("subtitle", 5, move |s, f| s.subtitle == id && f > 9_600)?;
    }
    if opened.chapters > 1 {
        check.session.command(Command::Chapter { index: 1 })?;
        check.until("chapter 2", 12, |s, f| s.chapter == 1 && f > 48_000)?;
    }
    let middle = opened.duration_ms / 2;
    check.session.command(Command::Seek {
        position_ms: middle,
    })?;
    check.until("seek to the middle", 12, near(middle))?;
    check.session.command(Command::Pause)?;
    check.until("pause", 3, |s, _| s.status == "paused")?;
    check.session.command(Command::Seek { position_ms: 1000 })?;
    check.until("seek while paused", 3, |s, _| {
        s.status == "paused" && s.position_ms < 2000
    })?;
    check.session.command(Command::Play)?;
    check.until("resume", 12, near(1000))?;
    let end = opened.duration_ms - 4000;
    check.session.command(Command::Seek { position_ms: end })?;
    check.until("end", 20, |s, _| s.status == "ended")?;
    check.session.command(Command::Play)?;
    check.until("replay", 12, near(0))?;
    if let Ok(border) = std::env::var("BORDER_MS") {
        // Play across the border between two clips and count what arrives.
        let border: i64 = border.parse().map_err(|_| "BORDER_MS")?;
        let position_ms = border - 3000;
        check.session.command(Command::Seek { position_ms })?;
        let started = Instant::now();
        check.until("across two clips", 20, move |s, _| {
            s.position_ms >= border + 3000
        })?;
        println!("   six seconds took {} ms", started.elapsed().as_millis());
    }
    for index in 0..opened.titles.min(3) {
        check.session.command(Command::Title { index })?;
        check.until(&format!("programme {}", index + 1), 12, move |s, f| {
            s.title == index && s.status == "playing" && f > 24_000
        })?;
    }
    check.session.close()
}
