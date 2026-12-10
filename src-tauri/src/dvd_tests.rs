use super::*;
#[test]
fn closing_status_never_waits_on_a_decoder_waiting_for_the_ui_loop() {
    let dvd = Dvd::default();
    *dvd.1.lock().unwrap() = Some("one".into());
    let guard = dvd.0.lock().unwrap();
    let query = dvd.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    let worker = std::thread::spawn(move || tx.send(query.token()).unwrap());
    let result = rx.recv_timeout(std::time::Duration::from_secs(1));
    drop(guard);
    worker.join().unwrap();
    assert_eq!(result.unwrap(), Some("one".into()));
}
#[test]
fn cancelled_opening_clears_its_marker_without_retiring_a_successor() {
    let dvd = Dvd::default();
    *dvd.1.lock().unwrap() = Some("one".into());
    {
        let _opening = Opening {
            dvd: &dvd,
            token: "one",
            published: false,
        };
    }
    assert!(!dvd.reading());
    *dvd.1.lock().unwrap() = Some("two".into());
    clear_token(&dvd, "one").unwrap();
    assert_eq!(dvd.token().as_deref(), Some("two"));
}

#[test]
fn stale_account_selection_cannot_replace_a_newer_native_grant() {
    let dvd = Dvd::default();
    let generation = Arc::new(AtomicU64::new(1));
    let stamps =
        crate::cd_accounts::capture([(Arc::new(Mutex::new(None)), generation.clone())]).unwrap();
    let path = std::env::temp_dir().join(format!(
        "phemios-dvd-grant-{}-{:?}.iso",
        std::process::id(),
        std::thread::current().id()
    ));
    let _file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .unwrap();
    let source = || Source::open(&path, SourceKind::Iso).unwrap();
    publish_selection(&dvd, &stamps, "new".into(), "owner".into(), source(), None).unwrap();
    generation.store(2, Ordering::SeqCst);
    assert!(
        publish_selection(&dvd, &stamps, "old".into(), "owner".into(), source(), None).is_err()
    );
    assert_eq!(dvd.0.lock().unwrap().pending.as_ref().unwrap().0, "new");
    drop(_file);
    std::fs::remove_file(path).unwrap();
}

fn selected_iso() -> (Dvd, PathBuf) {
    let path = std::env::temp_dir().join(format!(
        "phemios-dvd-eject-{}.iso",
        selection_token().unwrap()
    ));
    std::fs::write(&path, b"original-source").unwrap();
    let dvd = Dvd::default();
    dvd.0.lock().unwrap().pending = Some((
        "selected".into(),
        "owner".into(),
        Source::open(&path, SourceKind::Iso).unwrap(),
        None,
    ));
    (dvd, path)
}
#[test]
fn discovered_selection_is_idle_and_exposes_no_source_path() {
    let (dvd, path) = selected_iso();
    let library = dvd.0.lock().unwrap();
    let source = &library.pending.as_ref().unwrap().2;
    let value = idle_selection("selected", source);
    assert_eq!(value["media"]["status"], "idle");
    assert_eq!(value["media"]["subtitle"], -1);
    assert_eq!(value["media"]["audios"], json!([]));
    assert!(
        !value
            .to_string()
            .contains(path.parent().unwrap().to_str().unwrap())
    );
    assert!(!dvd.reading());
    std::fs::remove_file(path).unwrap();
}
#[test]
fn eject_requires_the_exact_grant_and_owner_and_preserves_refused_selection() {
    let (dvd, path) = selected_iso();
    let player = Player::default();
    for (token, owner) in [("retired", "owner"), ("selected", "other")] {
        assert!(
            dvd.eject(token, owner, &player, |_| panic!(
                "retired grant reached OS"
            ))
            .is_err()
        );
    }
    assert!(
        dvd.eject("selected", "owner", &player, |_| Err("OS refused".into()))
            .is_err()
    );
    assert!(dvd.0.lock().unwrap().pending.is_some());
    dvd.eject("selected", "owner", &player, |volume| {
        assert!(volume.is_none());
        Ok(())
    })
    .unwrap();
    assert!(dvd.0.lock().unwrap().pending.is_none());
    assert_eq!(std::fs::read(&path).unwrap(), b"original-source");
    std::fs::remove_file(path).unwrap();
}
#[test]
fn dvd_discovery_does_not_probe_a_playing_or_paused_cd() {
    for status in ["playing", "paused", "connecting"] {
        assert!(cd_reading(&json!({"source":"cd","status":status})));
    }
    assert!(!cd_reading(&json!({"source":"cd","status":"ended"})));
    assert!(!cd_reading(
        &json!({"source":"catalogue","status":"playing"})
    ));
}

#[test]
fn a_manually_selected_physical_disc_never_falls_back_to_file_closing() {
    let root = std::env::temp_dir().join(format!(
        "phemios-dvd-physical-{}",
        selection_token().unwrap()
    ));
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("VIDEO_TS.IFO"), b"test-structure").unwrap();
    let dvd = Dvd::default();
    dvd.0.lock().unwrap().pending = Some((
        "disc".into(),
        "owner".into(),
        Source::open(&root, SourceKind::Disc).unwrap(),
        None,
    ));
    assert!(
        dvd.eject("disc", "owner", &Player::default(), |_| panic!(
            "unknown drive was treated as a file"
        ))
        .is_err()
    );
    assert!(dvd.0.lock().unwrap().pending.is_some());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn dvd_resume_keeps_reader_running_while_the_audio_lease_is_recreated() {
    let player = Player::default();
    let revision = AtomicU64::new(7);
    let mut paused_by_watchdog = false;
    resume_audio(&revision, || {
        let observed = revision.load(Ordering::Acquire);
        // Pause/seek has retired lease 7; the new output is not published yet.
        if observed != 0 && player.media_status(observed, "dvd:fixture")?.revision != observed {
            paused_by_watchdog = true;
        }
        Ok(8)
    })
    .unwrap();
    assert!(
        !paused_by_watchdog,
        "opening audio must not park the resumed decoder"
    );
    assert_eq!(revision.load(Ordering::Acquire), 8);
}

#[test]
fn failed_dvd_resume_cannot_leave_the_reader_in_startup_admission() {
    let revision = AtomicU64::new(7);
    assert_eq!(
        resume_audio(&revision, || Err("output refused".into())),
        Err("output refused".into())
    );
    assert_eq!(revision.load(Ordering::Acquire), 7);
}

#[test]
fn dvd_output_projection_retains_source_channels_and_exposes_only_its_opened_epoch() {
    let format = phemios_dvd::Format {
        sample_rate: 48000,
        channel_mask: 0x60f,
        decoded_bits: 32,
        epoch: 7,
    };
    let snapshot = || Snapshot {
        audio_format: Some(format),
        ..Default::default()
    };
    let mut output = phemios_core::playback::MediaStatus::default();
    output.ready = true;
    output.source_epoch = 7;
    output.input_rate = 48000;
    output.output_rate = 48000;
    output.input_channels = 6;
    output.output_channels = 2;
    output.output_bits = 24;
    output.stereo_downmix = true;
    let media = observed_media(snapshot(), Some(output.clone())).unwrap();
    assert_eq!(media["audioFormat"]["channelMask"], 0x60f);
    assert_eq!(media["audioOutput"]["channels"], 2);
    assert_eq!(media["audioOutput"]["stereoDownmix"], true);
    let mut stale = output;
    stale.source_epoch = 8;
    assert!(observed_media(snapshot(), Some(stale)).unwrap()["audioOutput"].is_null());
}

#[test]
fn failed_dvd_retirement_releases_only_its_marker_and_keeps_the_error() {
    let dvd = Dvd::default();
    *dvd.1.lock().unwrap() = Some("one".into());
    assert_eq!(
        finish_close(&dvd, "one", Err("audio retirement failed".into())),
        Err("audio retirement failed".into())
    );
    assert!(
        !dvd.reading(),
        "a completed failed close must not trap the main-window close loop"
    );
    *dvd.1.lock().unwrap() = Some("two".into());
    assert!(finish_close(&dvd, "one", Err("old close failed".into())).is_err());
    assert_eq!(dvd.token().as_deref(), Some("two"));
    finish_close(&dvd, "two", Ok(())).unwrap();
    assert!(!dvd.reading());
}

#[test]
fn a_cd_refresh_waits_for_dvd_startup_and_rechecks_before_touching_its_source() {
    use std::{sync::mpsc, time::Duration};
    struct Image(std::path::PathBuf);
    impl Drop for Image {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    let image = Image(std::env::temp_dir().join(format!(
        "phemios-optical-scan-{}-{:?}",
        std::process::id(),
        std::thread::current().id()
    )));
    std::fs::create_dir(&image.0).unwrap();
    std::fs::write(image.0.join("audio.bin"), vec![0; 75 * 2352]).unwrap();
    let cue = image.0.join("audio.cue");
    let contents = |title: &str| {
        format!("TITLE \"{title}\"\nFILE audio.bin BINARY\nTRACK 01 AUDIO\nINDEX 01 00:00:00\n")
    };
    std::fs::write(&cue, contents("Original")).unwrap();
    let mut library = phemios_cd::Library::default();
    let id = library.open_image(&cue).unwrap();
    let cd = Arc::new(Mutex::new(library));
    let dvd = crate::dvd::Dvd::default();
    std::fs::write(&cue, contents("Changed")).unwrap();
    let (ready, waiting) = mpsc::sync_channel(1);
    let (send, received) = mpsc::sync_channel(1);
    let (worker, early) = start_optical(&cd, || {
        let worker = {
            let cd = cd.clone();
            let dvd = dvd.clone();
            let id = id.clone();
            std::thread::spawn(move || {
                ready.send(()).unwrap();
                // The native scan path only refreshes a private CUE, never hardware.
                send.send(crate::cd::scan(&cd, &dvd, &Player::default(), Some(&id)))
                    .unwrap();
            })
        };
        waiting.recv_timeout(Duration::from_secs(2)).unwrap();
        let early = received.recv_timeout(Duration::from_millis(200));
        *dvd.1.lock().unwrap() = Some("starting".into());
        Ok((worker, early))
    })
    .unwrap();
    let waited = early.is_err();
    let result = match early {
        Ok(result) => result,
        Err(_) => received.recv_timeout(Duration::from_secs(2)).unwrap(),
    };
    worker.join().unwrap();
    assert!(
        waited,
        "discovery must wait until DVD ownership is published"
    );
    assert_eq!(
        result.unwrap()["drives"][0]["disc"]["title"],
        "Original",
        "a queued refresh must recheck the DVD before touching its source"
    );
    dvd.close("starting", &Player::default()).unwrap();
    assert!(!dvd.reading());
    let result = crate::cd::scan(&cd, &dvd, &Player::default(), Some(&id)).unwrap();
    assert_eq!(result["drives"][0]["disc"]["title"], "Changed");
}
