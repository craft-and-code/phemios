//! Local CD transport shares callback consumption, waveform levels and the existing queue actor.
use super::{
    Command, State,
    cd_reader::{Event, Reader},
    output::{Output, Signals},
    update,
};
use std::{
    sync::{
        Arc, Mutex,
        atomic::Ordering,
        mpsc::{self, Receiver},
    },
    time::{Duration, Instant},
};
pub(super) fn profile(
    policy: super::Policy,
    settings: &aede_audio::playback::PlaybackProfile,
) -> Result<aede_audio::playback::PlaybackProfile, String> {
    let mut profile = if policy == super::Policy::Dsp {
        settings.clone()
    } else {
        aede_audio::playback::PlaybackProfile::default()
    };
    if profile
        .render
        .output_rate
        .is_some_and(|r| r != phemios_cd::SAMPLE_RATE)
    {
        return Err("La lecture CD conserve sa fréquence native de 44,1 kHz.".into());
    }
    profile.normalize = aede_audio::playback::Normalization::Off;
    profile.legacy = false;
    profile.validate()?;
    Ok(profile)
}
fn processor(
    profile: aede_audio::playback::PlaybackProfile,
    volume: f64,
) -> Result<aede_audio::playback::NativeMediaProcessor, String> {
    aede_audio::playback::NativeMediaProcessor::new(
        aede_audio::dsp::PcmFormat::new(phemios_cd::SAMPLE_RATE, 2).map_err(|e| e.to_string())?,
        aede_audio::dsp::ChannelLayout::STEREO,
        profile,
        volume,
    )
}
#[allow(clippy::too_many_arguments)]
pub(super) fn stream(
    disc: &phemios_cd::Disc,
    reference: &str,
    initial: u64,
    device: &str,
    policy: super::Policy,
    commands: &Receiver<Command>,
    state: &Mutex<State>,
    signals: &Arc<Signals>,
    denied: &Mutex<Option<String>>,
) -> Result<Option<Command>, String> {
    let track = disc.track(reference)?;
    let total = track.frames;
    let mut offset = (initial.saturating_mul(44100) / 1000).min(total);
    signals.paused.store(true, Ordering::Relaxed);
    let mut applied = profile(
        policy,
        &state.lock().map_err(|_| "État audio indisponible.")?.dsp,
    )?;
    let mut output = Output::open_cd(device, signals.clone(), applied.render)?;
    let mut dsp = processor(
        applied.clone(),
        f64::from_bits(signals.volume.load(Ordering::Relaxed)),
    )?;
    output.admit_presentation_precision(aede_audio::dsp::ChannelLayout::STEREO, Some(16))?;
    output.processed_pcm();
    signals.short_prefill.store(true, Ordering::Release);

    let reader = Reader::new(disc.clone(), track.number, offset);
    let mut epoch = 0;
    let mut read_position = offset;
    let mut ended = false;
    let mut paused = false;
    let mut pending: Option<(u64, std::vec::IntoIter<[f64; 8]>)> = None;
    let mut rendered = Vec::<[f64; 8]>::new().into_iter();
    let mut sent = 0u64;
    let mut seek_id = None;
    let mut progress = Instant::now();
    let mut last_consumed = 0;
    update(state, |s| {
        s.duration = Some(track.duration_ms());
        s.rate = 44100;
        s.cd_waveform = Some(super::cd_waveform::Envelope::new(reference, total));
    })?;
    loop {
        if let Some(error) = denied
            .lock()
            .map_err(|_| "Contrôle du compte indisponible.")?
            .clone()
        {
            return Err(error);
        }
        let consumed = output.consumed.load(Ordering::Relaxed);
        let chain = if super::chain::due(state, &format!("cd/{epoch}"), output.diagnostic_revision)?
        {
            Some(super::chain::Observed::pcm(
                format!("cd/{epoch}"),
                "cd",
                output.chain_endpoint(),
                aede_audio::dsp::PcmFormat::new(44100, 2).map_err(|e| e.to_string())?,
                Some(16),
                policy.name(),
                dsp.active_profile(),
                f64::from_bits(signals.volume.load(Ordering::Relaxed)),
                Some(dsp.diagnostics()),
            ))
        } else {
            None
        };
        update(state, |s| {
            if let Some(chain) = chain {
                super::chain::Observed::replace(&mut s.chain, chain);
                s.chain_open = true;
                s.original_chain = None;
            }
            s.position = (offset + consumed).min(total) * 1000 / 44100
        })?;
        match super::next_command(commands, signals) {
            Ok(Command::Crossfade(ms)) => update(state, |s| s.crossfade_ms = ms)?,
            Ok(Command::Policy(next)) if next == policy => {}
            Ok(Command::Pause) => {
                paused = true;
                signals.paused.store(true, Ordering::Relaxed);
                update(state, |s| s.status = "paused")?;
            }
            Ok(Command::Resume) => {
                paused = false;
                signals.paused.store(false, Ordering::Relaxed);
                progress = Instant::now();
                update(state, |s| s.status = "playing")?;
            }
            Ok(Command::Seek(ms, ticket)) => {
                signals.paused.store(true, Ordering::Relaxed);
                signals.finished.store(false, Ordering::Release);
                output.reset()?;
                applied = profile(
                    policy,
                    &state.lock().map_err(|_| "État audio indisponible.")?.dsp,
                )?;
                dsp = processor(
                    applied.clone(),
                    f64::from_bits(signals.volume.load(Ordering::Relaxed)),
                )?;

                offset = (ms.saturating_mul(44100) / 1000).min(total);
                epoch = reader.seek(offset)?;
                read_position = offset;
                pending = None;
                rendered = Vec::new().into_iter();
                ended = false;
                sent = 0;
                last_consumed = 0;
                seek_id = Some(ticket);
                progress = Instant::now();
                update(state, |s| {
                    s.position = offset * 1000 / 44100;
                    s.status = if paused { "paused" } else { "connecting" };
                })?;
            }
            Ok(command) => {
                signals.paused.store(true, Ordering::Relaxed);
                output.freeze()?;
                let consumed = output.consumed.load(Ordering::Relaxed);
                update(state, |s| {
                    s.position = (offset + consumed).min(total) * 1000 / 44100
                })?;
                return Ok(Some(command));
            }
            Err(mpsc::TryRecvError::Disconnected) => return Ok(Some(Command::Stop)),
            Err(mpsc::TryRecvError::Empty) => {}
        }
        if output.failed.load(Ordering::Relaxed) {
            return Err("La sortie audio a signalé une erreur ou une déconnexion.".into());
        }
        if pending.is_none() && rendered.len() == 0 && !ended {
            match reader.received.try_recv() {
                Ok(Event::Pcm(e, chunk)) if e == epoch => {
                    update(state, |s| {
                        if let Some(wave) = &mut s.cd_waveform {
                            wave.record(read_position, chunk.frames());
                        }
                    })?;
                    read_position += chunk.frames().len() as u64;
                    pending = Some((
                        e,
                        chunk
                            .frames()
                            .map(|f| [f[0], f[1], 0., 0., 0., 0., 0., 0.])
                            .collect::<Vec<_>>()
                            .into_iter(),
                    ));
                    progress = Instant::now();
                    if !paused {
                        signals.paused.store(false, Ordering::Relaxed);
                    }
                    update(state, |s| {
                        s.status = if paused { "paused" } else { "playing" };
                        if let Some(ticket) = seek_id.take() {
                            s.seek_id = ticket;
                        }
                    })?;
                }
                Ok(Event::End(e)) if e == epoch => {
                    rendered = dsp
                        .finish(f64::from_bits(signals.volume.load(Ordering::Relaxed)))?
                        .into_iter();
                    ended = true;
                    signals.finished.store(true, Ordering::Release);
                    progress = Instant::now();
                    update(state, |s| {
                        if let Some(ticket) = seek_id.take() {
                            s.seek_id = ticket;
                        }
                    })?;
                }
                Ok(Event::Error(error)) => return Err(error),
                Err(mpsc::TryRecvError::Disconnected) => {
                    return Err("Le flux du lecteur CD a été interrompu.".into());
                }
                _ => {}
            }
        }
        if rendered.len() == 0
            && let Some((_, frames)) = &mut pending
        {
            let source = frames.by_ref().take(512).collect::<Vec<_>>();
            let next = profile(
                policy,
                &state.lock().map_err(|_| "État audio indisponible.")?.dsp,
            )?;
            if next.render != applied.render || next.pre_downmix != applied.pre_downmix {
                signals.paused.store(true, Ordering::Relaxed);
                output.freeze()?;
                return Ok(Some(Command::Policy(policy)));
            }
            if next != applied {
                dsp.update(next.clone())?;
                applied = next;
            }
            rendered = dsp
                .push(
                    &source,
                    f64::from_bits(signals.volume.load(Ordering::Relaxed)),
                )?
                .into_iter();
            update(state, |s| s.diagnostics = Some(dsp.diagnostics()))?;
            if frames.len() == 0 {
                pending = None;
            }
        }
        output.update_live_lead(false, false);
        let slots = output.render_slots().min(rendered.len());
        for frame in rendered.by_ref().take(slots) {
            output
                .producer
                .push(frame)
                .map_err(|_| "Tampon audio CD indisponible.")?;
            sent += 1;
        }
        if ended
            && rendered.len() == 0
            && pending.is_none()
            && output.consumed.load(Ordering::Relaxed) == sent
            && !paused
        {
            update(state, |s| s.position = track.duration_ms())?;
            return Ok(None);
        }
        let current_consumed = output.consumed.load(Ordering::Relaxed);
        if current_consumed > last_consumed {
            progress = Instant::now();
            last_consumed = current_consumed;
        }
        if !paused && progress.elapsed() > Duration::from_secs(15) {
            return Err("Le lecteur CD ne répond plus.".into());
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}
#[cfg(test)]
#[path = "cd_stream_tests.rs"]
mod tests;
