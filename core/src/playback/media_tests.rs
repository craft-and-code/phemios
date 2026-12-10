use super::*;
use crate::playback::Policy;
#[test]
fn original_word_policies_and_virtual_outputs_never_enter_the_media_dsp() {
    for policy in [Policy::Dop, Policy::Integer] {
        assert!(admit(policy.name(), "").is_err());
    }
    for device in [
        "@hqplayer",
        "@dop/coreaudio:device",
        "@integer/coreaudio:device",
    ] {
        assert!(admit("dsp", device).is_err());
    }
    assert!(admit("dsp", "").is_ok());
    assert!(admit("without-effects", "device-one").is_ok());
}
#[test]
fn obsolete_cleanup_cannot_stop_the_successor_media_output() {
    let player = super::super::Player::default();
    let scope = "fictional-one";
    let (worker, stop) = fake_worker(2, scope);
    *player.media.lock().unwrap() = Some(worker);
    player.stop_media(1, scope).unwrap();
    player.stop_media(2, "fictional-other").unwrap();
    assert!(!stop.load(std::sync::atomic::Ordering::Acquire));
    player.stop_media(2, scope).unwrap();
    assert!(stop.load(std::sync::atomic::Ordering::Acquire));
    assert!(player.media.lock().unwrap().is_none());
}
fn fake_worker(
    revision: u64,
    scope: &str,
) -> (MediaWorker, std::sync::Arc<std::sync::atomic::AtomicBool>) {
    use std::sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    };
    let stop = Arc::new(AtomicBool::new(false));
    let worker_stop = stop.clone();
    let handle = std::thread::spawn(move || {
        while !worker_stop.load(Ordering::Acquire) {
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
    });
    (
        MediaWorker {
            revision,
            scope: scope.into(),
            reopen: AtomicBool::new(false),
            stop: stop.clone(),
            suspend: Arc::new(AtomicBool::new(true)),
            attempt: Arc::new(std::sync::atomic::AtomicU64::new(0)),
            gate: Arc::new(Mutex::new(())),
            level: Arc::new(std::sync::atomic::AtomicU64::new(1_f64.to_bits())),
            selection: Arc::new(Mutex::new(MediaConfiguration::default())),
            status: Arc::new(Mutex::new(MediaStatus::default())),
            handle,
        },
        stop,
    )
}

#[test]
fn effective_media_gain_never_overwrites_the_catalogue_volume() {
    let player = super::super::Player::default();
    let (worker, _) = fake_worker(3, "owned");
    let level = worker.level.clone();
    *player.media.lock().unwrap() = Some(worker);
    assert!(player.media_volume(3, "owned", f64::NAN).is_err());
    assert!(player.media_volume(3, "owned", 1.1).is_err());
    assert!(player.media_volume(3, "other", 0.2).is_err());
    player.media_volume(3, "owned", 0.2).unwrap();
    assert_eq!(
        f64::from_bits(level.load(std::sync::atomic::Ordering::Acquire)),
        0.2
    );
    assert_eq!(
        f64::from_bits(
            player
                .signals
                .volume
                .load(std::sync::atomic::Ordering::Acquire)
        ),
        0.5
    );
    player.stop_media(3, "owned").unwrap();
}
#[test]
fn native_resume_waits_for_media_output_retirement_without_unmuting_its_source() {
    use std::sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    };
    let player = super::super::Player::default();
    let stop = Arc::new(AtomicBool::new(false));
    let suspend = Arc::new(AtomicBool::new(false));
    let status = Arc::new(Mutex::new(MediaStatus {
        ready: true,
        suspended: false,
        ..Default::default()
    }));
    let (held_stop, held_suspend, held_status) = (stop.clone(), suspend.clone(), status.clone());
    let handle = std::thread::spawn(move || {
        while !held_stop.load(Ordering::Acquire) {
            if held_suspend.load(Ordering::Acquire) {
                std::thread::sleep(Duration::from_millis(30));
                let mut state = held_status.lock().unwrap();
                state.ready = false;
                state.suspended = true;
            }
            std::thread::sleep(Duration::from_millis(1));
        }
    });
    *player.media.lock().unwrap() = Some(MediaWorker {
        revision: 4,
        scope: "owner".into(),
        reopen: AtomicBool::new(false),
        stop: stop.clone(),
        suspend,
        attempt: Arc::new(AtomicU64::new(0)),
        gate: Arc::new(Mutex::new(())),
        level: Arc::new(AtomicU64::new(1_f64.to_bits())),
        selection: Arc::new(Mutex::new(MediaConfiguration::default())),
        status: status.clone(),
        handle,
    });
    let began = Instant::now();
    assert!(player.control("resume", serde_json::Value::Null).is_err()); // no catalogue selected
    assert!(began.elapsed() >= Duration::from_millis(25));
    assert!(!status.lock().unwrap().ready);
    assert!(!stop.load(Ordering::Acquire));
    player.stop_media(4, "owner").unwrap();
}

#[test]
fn profiles_are_owned_by_the_exact_media_lease_and_original_modes_cannot_replace_it() {
    let player = super::super::Player::default();
    let (worker, _) = fake_worker(6, "owner");
    let selection = worker.selection.clone();
    *player.media.lock().unwrap() = Some(worker);
    let document = PlaybackProfile::default().value().to_string();
    assert!(player.media_profile(5, "owner", &document, "dsp").is_err());
    assert!(player.media_profile(6, "other", &document, "dsp").is_err());
    let token = selection.lock().unwrap().token.clone();
    assert!(player.media_profile(6, "owner", &document, "dop").is_err());
    assert!(player.media_profile(6, "owner", "invalid", "dsp").is_err());
    assert!(Arc::ptr_eq(&token, &selection.lock().unwrap().token));
    player.media_profile(6, "owner", &document, "dsp").unwrap();
    assert_eq!(selection.lock().unwrap().policy, "dsp");
    assert!(!Arc::ptr_eq(&token, &selection.lock().unwrap().token));
    player.stop_media(6, "owner").unwrap();
}

#[test]
fn resume_reopens_a_pending_output_even_when_the_desired_profile_was_already_saved() {
    let player = super::super::Player::default();
    let (worker, _) = fake_worker(9, "owner");
    worker.suspend.store(false, Ordering::Release);
    worker.selection.lock().unwrap().policy = "dsp".into();
    *worker.status.lock().unwrap() = MediaStatus {
        revision: 9,
        ready: true,
        input_rate: 48000,
        output_rate: 48000,
        ..Default::default()
    };
    let status = worker.status.clone();
    let attempt = worker.attempt.clone();
    *player.media.lock().unwrap() = Some(worker);
    let mut profile = PlaybackProfile::default();
    profile.render.output_rate = Some(96000);
    let document = profile.document().unwrap().to_string();
    player.media_profile(9, "owner", &document, "dsp").unwrap();
    let attempted = attempt.clone();
    let acknowledge = std::thread::spawn(move || {
        let until = Instant::now() + Duration::from_millis(200);
        while attempted.load(Ordering::Acquire) == 0 && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(1));
        }
        if attempted.load(Ordering::Acquire) != 0 {
            let mut state = status.lock().unwrap();
            state.ready = true;
            state.suspended = false;
            state.output_rate = 96000;
        }
    });
    let state = player
        .start_media_source(
            "owner".into(),
            "".into(),
            "dsp".into(),
            document,
            || Ok(()),
            || Err("No device should be opened in this simulated worker.".into()),
            || Ok(()),
        )
        .unwrap();
    acknowledge.join().unwrap();
    player.stop_media(9, "owner").unwrap();
    assert_eq!(attempt.load(Ordering::Acquire), 1);
    assert_eq!(state.output_rate, 96000);
}

#[test]
fn media_admission_waits_for_an_output_under_construction_before_requesting_its_successor() {
    let player = Arc::new(super::super::Player::default());
    let (worker, _) = fake_worker(10, "owner");
    let gate = worker.gate.clone();
    let attempt = worker.attempt.clone();
    let status = worker.status.clone();
    *player.media.lock().unwrap() = Some(worker);
    let constructing = gate.lock().unwrap();
    let preparing = player.clone();
    let task = std::thread::spawn(move || {
        preparing.start_media_source(
            "owner".into(),
            "".into(),
            "without-effects".into(),
            PlaybackProfile::default().value().to_string(),
            || Ok(()),
            || Err("Unused simulated source.".into()),
            || Ok(()),
        )
    });
    std::thread::sleep(Duration::from_millis(30));
    let premature = attempt.load(Ordering::Acquire);
    drop(constructing);
    let until = Instant::now() + Duration::from_secs(1);
    while attempt.load(Ordering::Acquire) == 0 && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(1));
    }
    *status.lock().unwrap() = MediaStatus {
        revision: 10,
        ready: true,
        input_rate: 48000,
        output_rate: 48000,
        ..Default::default()
    };
    let result = task.join().unwrap();
    player.stop_media(10, "owner").unwrap();
    assert!(result.is_ok());
    assert_eq!(
        premature, 0,
        "a retiring constructor must finish before its successor request is published"
    );
}

#[test]
fn successor_pcm_preparation_waits_for_the_previous_source_constructor() {
    use super::super::{MediaCapture, MediaInput, MediaRoute};
    let player = Arc::new(super::super::Player::default());
    let input = MediaInput::default();
    let (worker, _) = fake_worker(12, "owner");
    let document = PlaybackProfile::default().value().to_string();
    worker.selection.lock().unwrap().profile = PlaybackProfile::from_json(&document).unwrap();
    worker.suspend.store(false, Ordering::Release);
    *worker.status.lock().unwrap() = MediaStatus {
        revision: 12,
        ready: true,
        input_rate: 48000,
        output_rate: 48000,
        ..Default::default()
    };
    let gate = worker.gate.clone();
    *player.media.lock().unwrap() = Some(worker);
    let opening = gate.lock().unwrap();
    let prepared = Arc::new(AtomicBool::new(false));
    let did_prepare = prepared.clone();
    let feed = input.clone();
    let task = std::thread::spawn(move || {
        player.start_media_source(
            "owner".into(),
            "".into(),
            "without-effects".into(),
            document,
            move || {
                feed.activate(
                    "owner",
                    MediaCapture {
                        token: "b".repeat(32),
                        rate: 48000,
                        route: MediaRoute::Main,
                        initial: vec![0.; 256],
                    },
                )?;
                did_prepare.store(true, Ordering::Release);
                Ok(())
            },
            || Err("Unused simulated source".into()),
            || Ok(()),
        )
    });
    let until = Instant::now() + Duration::from_millis(100);
    while !prepared.load(Ordering::Acquire) && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(1));
    }
    // The prior constructor finishes before relinquishing its physical-output gate.
    input
        .activate(
            "owner",
            MediaCapture {
                token: "a".repeat(32),
                rate: 48000,
                route: MediaRoute::Main,
                initial: vec![0.; 256],
            },
        )
        .unwrap();
    drop(opening);
    let result = task.join().unwrap();
    assert!(result.unwrap().ready);
    assert!(
        input.matches("owner", &"b".repeat(32)),
        "the prior constructor replaced the successor's input"
    );
}
#[test]
fn a_silent_native_menu_is_admitted_without_a_guessed_format_or_audio_device() {
    struct Silent;
    impl MediaSource for Silent {
        fn sample_rate(&self) -> u32 {
            0
        }
        fn read(&mut self, _: &mut [[f64; 2]]) -> Result<usize, String> {
            panic!("A silent menu must not read stereo PCM")
        }
        fn restart(&mut self) -> Result<(), String> {
            Ok(())
        }
        fn native_format(&self) -> bool {
            true
        }
        fn format(&self) -> Result<Option<MediaFormat>, String> {
            Ok(None)
        }
    }
    let player = super::super::Player::default();
    let opened = Arc::new(AtomicBool::new(false));
    let opening = opened.clone();
    let state = player
        .start_native_media_source(
            "silent-dvd".into(),
            "".into(),
            "dsp".into(),
            PlaybackProfile::default().value().to_string(),
            || Ok(()),
            move || {
                opening.store(true, Ordering::Release);
                Ok(Box::new(Silent))
            },
            || Ok(()),
        )
        .unwrap();
    let until = Instant::now() + Duration::from_secs(2);
    while !opened.load(Ordering::Acquire) {
        assert!(Instant::now() < until);
        std::thread::yield_now();
    }
    assert!(state.revision > 0);
    assert!(
        !player
            .media_status(state.revision, "silent-dvd")
            .unwrap()
            .ready
    );
    player.stop_media(state.revision, "silent-dvd").unwrap();
}
#[test]
fn the_stereo_bus_adapter_refuses_short_scratch_before_calling_the_source() {
    struct Source;
    impl MediaSource for Source {
        fn sample_rate(&self) -> u32 {
            48000
        }
        fn read(&mut self, _: &mut [[f64; 2]]) -> Result<usize, String> {
            panic!("invalid scratch must not reach the source")
        }
        fn restart(&mut self) -> Result<(), String> {
            Ok(())
        }
    }
    let mut source = Source;
    let format = source.format().unwrap().unwrap();
    assert!(
        source
            .read_bus(format, &mut [[0.; 8]; 2], &mut [[0.; 2]; 1])
            .is_err()
    );
}

#[test]
fn media_reopen_cannot_publish_the_previous_attempts_chain_while_waiting_for_ack() {
    let player = super::super::Player::default();
    let (worker, _) = fake_worker(11, "diagnostic");
    worker.suspend.store(false, Ordering::Release);
    worker.attempt.store(3, Ordering::Release);
    let mut previous = super::super::chain::tests::observed();
    previous.value["id"] = serde_json::json!("media/11/2/4/1");
    previous.value["route"] = serde_json::json!("media");
    *worker.status.lock().unwrap() = MediaStatus {
        revision: 11,
        ready: true,
        input_rate: 48000,
        output_rate: 48000,
        chain: Some(previous),
        ..Default::default()
    };
    *player.media.lock().unwrap() = Some(worker);
    let result = player.audio_chain().unwrap();
    player.stop_media(11, "diagnostic").unwrap();
    assert!(result.is_none());
}

#[test]
fn current_media_attempt_reports_its_own_live_state_despite_a_paused_catalogue() {
    let player = super::super::Player::default();
    let (worker, _) = fake_worker(11, "diagnostic");
    worker.suspend.store(false, Ordering::Release);
    worker.attempt.store(3, Ordering::Release);
    let observed = super::super::chain::Observed::pcm(
        "media/11/3/4".into(),
        "media",
        super::super::chain::Endpoint {
            revision: 1,
            rate: 48000,
            channels: 2,
            bits: 24,
            sample_format: Some(cpal::SampleFormat::I24),
            kind: "device",
            health: serde_json::Value::Null,
            consumed: 48000,
        },
        PcmFormat::new(48000, 2).unwrap(),
        None,
        "dsp",
        PlaybackProfile::neutral(),
        1.,
        None,
    );
    *worker.status.lock().unwrap() = MediaStatus {
        revision: 11,
        ready: true,
        input_rate: 48000,
        output_rate: 48000,
        chain: Some(observed),
        ..Default::default()
    };
    *player.media.lock().unwrap() = Some(worker);
    player.state.lock().unwrap().status = "paused";
    let result = player.audio_chain().unwrap().unwrap();
    player.stop_media(11, "diagnostic").unwrap();
    assert_eq!(result["state"], "playing");
    assert_eq!(result["live"], true);
}

#[test]
fn native_output_facts_are_source_epoch_bound_and_never_report_pending_or_retired_outputs() {
    let mut status = MediaStatus {
        ready: true,
        source_epoch: 7,
        input_rate: 48000,
        output_rate: 48000,
        input_channels: 6,
        output_channels: 2,
        output_bits: 24,
        stereo_downmix: true,
        ..Default::default()
    };
    let output = status.native_output(7).unwrap();
    assert_eq!(output["channels"], 2);
    assert_eq!(output["sampleRate"], 48000);
    assert_eq!(output["bits"], 24);
    assert_eq!(output["stereoDownmix"], true);
    assert!(status.native_output(8).is_none());
    status.ready = false;
    assert!(status.native_output(7).is_none());
    status.ready = true;
    status.suspended = true;
    assert!(status.native_output(7).is_none());
    status.suspended = false;
    status.error = "retired".into();
    assert!(status.native_output(7).is_none());
}
