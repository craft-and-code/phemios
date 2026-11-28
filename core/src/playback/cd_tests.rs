use super::*;
#[test]
fn cd_mode_changes_keep_the_original_transport_guard_and_do_not_mute_without_a_worker() {
    let player = Player::default();
    player.state.lock().unwrap().local_cd = true;
    player.signals.paused.store(false, Ordering::Relaxed);
    assert!(player.control("policy", json!("without-effects")).is_ok());
    assert!(!player.signals.paused.load(Ordering::Relaxed));
    assert!(
        player
            .control("policy", json!("dsp"))
            .unwrap_err()
            .contains("Aucune lecture active")
    );
    assert!(player.control("policy", json!("dop")).is_err());
    assert!(player.control("policy", json!("bit-perfect")).is_err());
    assert!(!player.signals.paused.load(Ordering::Relaxed));
    assert!(player.is_cd().unwrap());
    player.clear().unwrap();
    assert!(!player.is_cd().unwrap());
}
#[test]
fn refused_cd_admission_preserves_the_running_profile() {
    let directory = std::env::temp_dir().join(format!(
        "phemios-cd-admission-{}-{:?}",
        std::process::id(),
        std::thread::current().id()
    ));
    std::fs::create_dir(&directory).unwrap();
    std::fs::write(directory.join("disc.bin"), vec![0; 2352 * 2]).unwrap();
    std::fs::write(
        directory.join("disc.cue"),
        "FILE \"disc.bin\" BINARY\n TRACK 01 AUDIO\n INDEX 01 00:00:00\n",
    )
    .unwrap();
    let mut library = phemios_cd::Library::default();
    let id = library.open_image(&directory.join("disc.cue")).unwrap();
    let disc = library
        .snapshot()
        .iter()
        .find(|row| row.id == id)
        .unwrap()
        .disc
        .clone()
        .unwrap();
    let player = Player::default();
    let original = player.state.lock().unwrap().dsp.clone();
    let requested = aede_audio::playback::PlaybackProfile {
        preamp: -6.,
        ..Default::default()
    };
    std::thread::scope(|scope| {
        assert!(
            scope
                .spawn(|| {
                    let _guard = player.worker.lock().unwrap();
                    panic!("simulate unavailable worker admission");
                })
                .join()
                .is_err()
        );
    });
    let tracks = vec![format!("track:cd/{}/1", disc.token)];
    assert!(
        player
            .start_cd(
                disc,
                tracks,
                "".into(),
                0,
                None,
                "dsp",
                &requested.value().to_string()
            )
            .is_err()
    );
    let actual = player.state.lock().unwrap().dsp.clone();
    drop(library);
    std::fs::remove_dir_all(directory).unwrap();
    assert_eq!(actual, original);
}

#[test]
fn incompatible_cd_clock_edits_are_refused_before_replacing_the_running_profile() {
    let mut incompatible = aede_audio::playback::PlaybackProfile::default();
    incompatible.render.output_rate = Some(96000);
    let document = incompatible.document().unwrap();
    for policy in [Policy::Dsp, Policy::WithoutEffects] {
        for action in ["dsp_profile", "dsp_settings"] {
            let player = Player::default();
            {
                let mut state = player.state.lock().unwrap();
                state.local_cd = true;
                state.policy = policy;
                state.status = "playing";
                state.rate = 44100;
            }
            player.signals.paused.store(false, Ordering::Relaxed);
            let before = player.state.lock().unwrap().dsp.clone();
            let error = player.control(action, document.clone()).unwrap_err();
            assert!(error.contains("44,1 kHz"), "{error}");
            assert_eq!(player.state.lock().unwrap().dsp, before);
            assert!(!player.signals.paused.load(Ordering::Relaxed));
            assert_eq!(player.state.lock().unwrap().status, "playing");
            player
                .control("dsp_settings", json!({"preamp":-3.}))
                .unwrap();
            assert_eq!(player.state.lock().unwrap().dsp.preamp, -3.);
        }
    }
    let catalogue = Player::default();
    catalogue.control("dsp_profile", document).unwrap();
    assert_eq!(
        catalogue.state.lock().unwrap().dsp.render.output_rate,
        Some(96000)
    );
}
#[test]
fn cd_mode_switch_preflights_a_retained_incompatible_clock_without_muting() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.local_cd = true;
        state.status = "playing";
        state.policy = Policy::WithoutEffects;
        state.dsp.render.output_rate = Some(96000);
    }
    player.signals.paused.store(false, Ordering::Relaxed);
    let error = player.control("policy", json!("dsp")).unwrap_err();
    assert!(error.contains("44,1 kHz"), "{error}");
    assert!(!player.signals.paused.load(Ordering::Relaxed));
    assert!(player.state.lock().unwrap().policy == Policy::WithoutEffects);
}
