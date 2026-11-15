use super::*;
#[test]
fn transport_validation_and_idle_state_do_not_open_audio_or_expose_credentials() {
    let player = Player::default();
    assert_eq!(player.snapshot().unwrap()["status"], "idle");
    assert!(player.control("volume", json!(-0.1)).is_err());
    assert!(player.control("volume", json!(1.1)).is_err());
    assert!(player.control("seek", json!(86_400_001)).is_err());
    assert!(player.control("seek", json!(-1)).is_err());
    assert!(player.control("shuffle", Value::Null).is_err());
    assert!(player.control("shuffle", Value::Bool(true)).is_err());
    assert!(player.control("resume", Value::Null).is_err());
    player.control("volume", json!(0.25)).unwrap();
    player.halt().unwrap();
    let snapshot = player.snapshot().unwrap();
    assert_eq!(snapshot["volume"], 0.25);
    assert!(snapshot.get("token").is_none());
    assert!(snapshot.get("server").is_none());
}

#[test]
fn snapshot_exposes_meters_only_for_active_unpaused_consumption() {
    let player = Player::default();
    for level in &player.signals.levels {
        level.store(0.5_f32.to_bits(), Ordering::Relaxed);
    }
    player.state.lock().unwrap().status = "playing";
    player.signals.paused.store(false, Ordering::Relaxed);
    assert_eq!(
        player.snapshot().unwrap()["levels"],
        json!([0.5, 0.5, 0.5, 0.5])
    );
    player.signals.paused.store(true, Ordering::Relaxed);
    assert_eq!(
        player.snapshot().unwrap()["levels"],
        json!([0., 0., 0., 0.])
    );
    player.signals.paused.store(false, Ordering::Relaxed);
    for status in ["idle", "paused", "ended", "error", "connecting"] {
        player.state.lock().unwrap().status = status;
        assert_eq!(
            player.snapshot().unwrap()["levels"],
            json!([0., 0., 0., 0.])
        );
    }
}

#[test]
fn seek_tickets_distinguish_accepted_commands_from_applied_positions() {
    let player = Player::default();
    let (tx, rx) = mpsc::sync_channel(4);
    let (keep_tx, keep_rx) = mpsc::channel();
    *player.worker.lock().unwrap() = Some(Worker {
        commands: tx,
        handle: std::thread::spawn(move || {
            let _ = keep_rx.recv();
        }),
    });
    player.state.lock().unwrap().status = "playing";
    player.control("sleep_fade", json!(10_000)).unwrap();
    let ticket = player.seek(4500).unwrap();
    assert_eq!(player.snapshot().unwrap()["sleep_fading"], false);
    assert!(ticket > 0);
    assert_eq!(player.snapshot().unwrap()["seek_id"], 0);
    match rx.recv().unwrap() {
        Command::Seek(position, id) => {
            assert_eq!(position, 4500);
            assert_eq!(id, ticket);
        }
        _ => panic!("expected seek"),
    }
    assert!(player.seek(86_400_001).is_err());
    keep_tx.send(()).unwrap();
    player.halt().unwrap();
}
#[test]
fn enabling_shuffle_does_not_pause_or_send_a_stream_restart_command() {
    let player = Player::default();
    let (commands, receiver) = std::sync::mpsc::sync_channel(32);
    let (release, wait) = std::sync::mpsc::channel();
    let handle = std::thread::spawn(move || {
        let _ = wait.recv();
    });
    *player.worker.lock().unwrap() = Some(Worker { commands, handle });
    {
        let mut state = player.state.lock().unwrap();
        state.status = "playing";
        state.total = 5;
        state.index = 1;
        state.queue = (0..5).collect();
        state.position = 1234;
    }
    player.signals.paused.store(false, Ordering::Relaxed);
    assert!(player.control("jump", serde_json::json!(5)).is_err());
    assert!(!player.signals.paused.load(Ordering::Relaxed));
    player.control("shuffle", serde_json::json!(true)).unwrap();
    assert!(!player.signals.paused.load(Ordering::Relaxed));
    assert!(matches!(
        receiver.try_recv(),
        Err(std::sync::mpsc::TryRecvError::Empty)
    ));
    let state = player.snapshot().unwrap();
    assert_eq!(state["position_ms"], 1234);
    assert_eq!(state["index"], 1);
    assert_eq!(state["shuffled"], true);
    release.send(()).unwrap();
    player.halt().unwrap();
}

#[test]
fn manual_queue_order_preserves_sound_and_rejects_stale_selections() {
    let player = Player::default();
    let (commands, receiver) = mpsc::sync_channel(32);
    let (release, wait) = mpsc::channel();
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(move || {
            let _ = wait.recv();
        }),
    });
    {
        let mut state = player.state.lock().unwrap();
        state.status = "playing";
        state.total = 4;
        state.index = 1;
        state.reference = "track:current".into();
        state.queue = vec![0, 1, 2, 3];
        state.position = 1234;
    }
    player.signals.paused.store(false, Ordering::Relaxed);
    let id = player.snapshot().unwrap()["queue_id"].clone();
    let result = player.control("queue", json!({"queue_id":id,"order":[3,2,1,0]}));
    // Always release the worker, including when the regression assertion fails.
    let snapshot = player.snapshot().unwrap();
    let paused = player.signals.paused.load(Ordering::Relaxed);
    let command = receiver.try_recv();
    let invalid = player.control("queue", json!({"queue_id":id,"order":[0,0,1,2]}));
    let stale = player.control("queue", json!({"queue_id":999,"order":[0,1,2,3]}));
    release.send(()).unwrap();
    assert!(result.is_ok(), "{result:?}");
    assert_eq!(snapshot["queue"], json!([3, 2, 1, 0]));
    assert_eq!(snapshot["index"], 1);
    assert_eq!(snapshot["position_ms"], 1234);
    assert!(!paused);
    assert!(matches!(command, Err(mpsc::TryRecvError::Empty)));
    assert!(invalid.is_err());
    assert!(stale.is_err());
    assert_eq!(player.snapshot().unwrap()["queue"], json!([3, 2, 1, 0]));
    player.halt().unwrap();
}

#[test]
fn crossfade_and_repeat_are_bounded_idle_controls_without_network_or_audio() {
    let player = Player::default();
    player.control("crossfade", json!(2500)).unwrap();
    player.control("repeat", json!("all")).unwrap();
    assert_eq!(player.snapshot().unwrap()["crossfade_ms"], 2500);
    assert_eq!(player.snapshot().unwrap()["repeat"], "all");
    for value in [json!(-1), json!(10001), json!(1.5), json!("500")] {
        assert!(player.control("crossfade", value).is_err());
    }
    assert!(player.control("repeat", json!("random")).is_err());
    assert_eq!(player.snapshot().unwrap()["status"], "idle");
}

#[test]
fn native_preparation_is_only_projected_during_source_connection() {
    let player = Player::default();
    assert!(player.snapshot().unwrap()["preparation"].is_null());
    update(&player.state, |state| {
        state.preparation = Some("album_normalization");
        state.status = "connecting";
        state.position = 1234;
    })
    .unwrap();
    let snapshot = player.snapshot().unwrap();
    assert_eq!(snapshot["preparation"], "album_normalization");
    assert_eq!(snapshot["status"], "connecting");
    assert_eq!(snapshot["position_ms"], 1234);
    assert_eq!(snapshot["history_confirmed"], false);
    for status in ["playing", "paused", "idle", "ended", "error"] {
        update(&player.state, |state| state.status = status).unwrap();
        assert!(player.snapshot().unwrap()["preparation"].is_null());
    }
}

#[test]
fn history_revision_is_only_exposed_for_a_continuous_pcm_visit() {
    let player = Player::default();
    assert!(player.snapshot().unwrap().get("history_revision").is_none());
    update(&player.state, |state| state.history_revision = Some(0)).unwrap();
    assert_eq!(player.snapshot().unwrap()["history_revision"], 0);
    player.clear().unwrap();
    assert!(player.snapshot().unwrap().get("history_revision").is_none());
}

#[test]
fn changing_crossfade_including_zero_preserves_active_and_paused_output() {
    let player = Player::default();
    let (commands, receiver) = mpsc::sync_channel(32);
    let (release, wait) = mpsc::channel();
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(move || {
            let _ = wait.recv();
        }),
    });
    let mut observations = Vec::new();
    for paused in [false, true] {
        player.signals.paused.store(paused, Ordering::Relaxed);
        {
            let mut state = player.state.lock().unwrap();
            state.status = if paused { "paused" } else { "playing" };
            state.reference = "track:current".into();
            state.position = 1234;
        }
        for ms in [5000, 0, 1000] {
            let result = player.control("crossfade", json!(ms));
            observations.push((
                paused,
                result,
                player.signals.paused.load(Ordering::Relaxed),
                player.snapshot().unwrap(),
                receiver.try_recv(),
                ms,
            ));
        }
    }
    release.send(()).unwrap();
    player.halt().unwrap();
    for (paused, result, actual, state, command, ms) in observations {
        assert!(result.is_ok());
        assert_eq!(actual, paused, "crossfade must never suspend the output");
        assert_eq!(state["status"], if paused { "paused" } else { "playing" });
        assert_eq!(state["position_ms"], 1234);
        assert_eq!(state["reference"], "track:current");
        assert!(matches!(command, Ok(Command::Crossfade(value)) if value == ms));
    }
}

#[test]
fn mode_changes_never_suspend_the_current_audio_or_rewrite_its_position() {
    let player = Player::default();
    let (commands, receiver) = mpsc::sync_channel(32);
    let (release, wait) = mpsc::channel();
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(move || {
            let _ = wait.recv();
        }),
    });
    let mut observed = Vec::new();
    for paused in [false, true] {
        player.signals.paused.store(paused, Ordering::Relaxed);
        {
            let mut state = player.state.lock().unwrap();
            state.status = if paused { "paused" } else { "playing" };
            state.position = 1234;
        }
        for mode in ["dsp", "without-effects"] {
            let result = player.control("policy", json!(mode));
            observed.push((
                paused,
                result,
                player.signals.paused.load(Ordering::Relaxed),
                player.snapshot().unwrap(),
                receiver.try_recv(),
            ));
        }
    }
    release.send(()).unwrap();
    player.halt().unwrap();
    for (paused, result, actual, snapshot, command) in observed {
        assert!(result.is_ok());
        assert_eq!(actual, paused, "mode selection must not suspend audio");
        assert_eq!(snapshot["position_ms"], 1234);
        assert!(matches!(command, Ok(Command::Policy(_))));
    }
}

#[test]
fn dop_controls_mute_original_frames_and_reject_gain_processing_and_pcm_routes() {
    let player = Player::default();
    let (commands, receiver) = mpsc::sync_channel(32);
    let (release, wait) = mpsc::channel();
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(move || {
            let _ = wait.recv();
        }),
    });
    {
        let mut state = player.state.lock().unwrap();
        state.policy = Policy::Dop;
        state.status = "playing";
    }
    let gain = player.control("volume", json!(0.2));
    let fade = player.control("crossfade", json!(200));
    let policy = player.control("policy", json!("dsp"));
    let pcm = player.control("output", json!("pcm-device"));
    player.control("mute", json!(true)).unwrap();
    let muted = player.snapshot().unwrap()["dop_muted"].clone();
    let empty = receiver.try_recv();
    release.send(()).unwrap();
    player.halt().unwrap();
    assert!(gain.is_err());
    assert!(fade.is_err());
    assert!(policy.is_err());
    assert!(pcm.is_err());
    assert_eq!(muted, true);
    assert!(matches!(empty, Err(mpsc::TryRecvError::Empty)));
    // Once the exclusive owner has retired, future PCM settings are usable.
    player.control("volume", json!(0.2)).unwrap();
    player.control("crossfade", json!(200)).unwrap();
    assert_eq!(player.snapshot().unwrap()["volume"], json!(0.2_f32));
    assert_eq!(player.snapshot().unwrap()["crossfade_ms"], 200);
}

#[test]
fn dop_snapshot_never_presents_retained_pcm_measurements_as_dsd_output() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.policy = Policy::Dop;
        state.status = "playing";
    }
    player.signals.paused.store(false, Ordering::Relaxed);
    player
        .signals
        .level
        .store(0.8_f32.to_bits(), Ordering::Relaxed);
    for level in &player.signals.levels {
        level.store(0.8_f32.to_bits(), Ordering::Relaxed);
    }
    for band in &player.signals.spectrum {
        band.store(0.8_f32.to_bits(), Ordering::Relaxed);
    }
    player.signals.underrun_frames.store(123, Ordering::Relaxed);
    let snapshot = player.snapshot().unwrap();
    assert_eq!(snapshot["level"], 0.);
    assert_eq!(snapshot["levels"], json!(vec![0.; 4]));
    assert_eq!(snapshot["spectrum"], json!(vec![0.; 24]));
    assert_eq!(snapshot["underrun_frames"], 0);
}

fn worker_with_cleanup_failure(player: &Player) {
    let (commands, received) = mpsc::sync_channel(4);
    let state = player.state.clone();
    {
        let mut held = state.lock().unwrap();
        held.status = "playing";
        held.reference = "track:old".into();
        held.queue_id = 7;
        held.total = 1;
        held.tracks = vec!["track:old".into()];
        held.queue = vec![0];
        held.position = 1234;
        held.policy = Policy::Dop;
    }
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(move || {
            assert!(matches!(received.recv().unwrap(), Command::Stop));
            let mut held = state.lock().unwrap();
            held.status = "error";
            held.error = "native restoration failed; history not saved".into();
        }),
    });
}
#[test]
fn replacement_reports_retired_cleanup_failure_before_starting_another_owner() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (started, receiving) = mpsc::channel();
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(std::time::Duration::from_secs(3)))
            .unwrap();
        let mut socket = tungstenite::accept(tcp).unwrap();
        let request: Value =
            serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(request["type"], "start");
        // No format/payload is sent: the replacement cannot open physical audio.
        started.send(()).unwrap();
        let stop: Value = serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop, json!({"type":"stop","epoch":0,"frames":0}));
        socket
            .send(tungstenite::Message::Text(
                json!({"type":"saved"}).to_string().into(),
            ))
            .unwrap();
        socket.close(None).unwrap();
    });
    let player = Player::default();
    worker_with_cleanup_failure(&player);
    let launch = |client| {
        player.launch(
            actor::Source::Remote(client),
            vec!["track:new".into()],
            "@dop/coreaudio:test".into(),
            0,
            Policy::Dop,
            None,
            None,
            false,
        )
    };
    let first = launch(client.clone());
    let observed = player.snapshot().unwrap();
    let retired = player.worker.lock().unwrap().is_none();
    // On the old implementation the first launch already starts this socket.
    // Always retire it, so the failing regression leaves no detached worker.
    let retry = if first.is_err() {
        launch(client)
    } else {
        Ok(())
    };
    receiving
        .recv_timeout(std::time::Duration::from_secs(3))
        .unwrap();
    let final_stop = player.halt();
    peer.join().unwrap();
    assert!(
        first
            .as_ref()
            .is_err_and(|error| error.contains("native restoration failed")
                && error.contains("history not saved")),
        "{first:?}"
    );
    assert!(retired);
    assert_eq!(observed["status"], "error");
    assert_eq!(observed["reference"], "track:old");
    assert_eq!(observed["position_ms"], 1234);
    assert_eq!(observed["queue_id"], 7);
    assert!(retry.is_ok());
    assert!(final_stop.is_ok(), "{final_stop:?}");
}
#[test]
fn stop_and_clear_report_a_new_cleanup_failure_once_before_an_explicit_retry() {
    for clear in [false, true] {
        let player = Player::default();
        worker_with_cleanup_failure(&player);
        let first = if clear { player.clear() } else { player.halt() };
        let observed = player.snapshot().unwrap();
        let retired = player.worker.lock().unwrap().is_none();
        let retry = if clear { player.clear() } else { player.halt() };
        assert!(
            first
                .as_ref()
                .is_err_and(|error| error.contains("native restoration failed")
                    && error.contains("history not saved")),
            "{first:?}"
        );
        assert!(retired);
        assert_eq!(observed["status"], "error");
        assert_eq!(observed["reference"], "track:old");
        assert_eq!(observed["position_ms"], 1234);
        assert!(retry.is_ok());
        assert_eq!(player.snapshot().unwrap()["status"], "idle");
    }
}
#[test]
fn an_already_failed_retired_worker_is_reported_once_and_an_explicit_retry_can_acknowledge_it() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.status = "error";
        state.error = "already failed restoration".into();
    }
    let (commands, _received) = mpsc::sync_channel(4);
    let handle = std::thread::spawn(|| {});
    while !handle.is_finished() {
        std::thread::yield_now();
    }
    *player.worker.lock().unwrap() = Some(Worker { commands, handle });
    let first = player.halt();
    let observed = player.snapshot().unwrap();
    let retry = player.halt();
    assert_eq!(first, Err("already failed restoration".into()));
    assert_eq!(observed["status"], "error");
    assert!(retry.is_ok());
    assert_eq!(player.snapshot().unwrap()["status"], "idle");
}

#[test]
fn integer_start_admits_catalogue_tracks_through_its_own_wire_builder() {
    let player = Player::default();
    let client = crate::network::test_support::client("http://127.0.0.1:1".into());
    for (tracks, device) in [
        (
            vec!["/private/source.flac".into()],
            "@integer/coreaudio:fixture",
        ),
        (
            vec![format!("track:{}", "x".repeat(3500))],
            "@integer/coreaudio:fixture",
        ),
        (vec!["track:one".into()], "ordinary-output"),
    ] {
        assert!(
            player
                .start(client.clone(), tracks, device.into(), 0, "bit-perfect")
                .is_err()
        );
        assert!(player.worker.lock().unwrap().is_none());
    }
    // The unreachable test authority never supplies a format, so no device opens.
    let accepted = player.start(
        client,
        vec!["track:one".into(), "track:two".into()],
        "@integer/coreaudio:fixture".into(),
        1,
        "bit-perfect",
    );
    if let Some(worker) = player.worker.lock().unwrap().take() {
        worker.handle.join().unwrap();
    }
    assert!(accepted.is_ok(), "{accepted:?}");
}

#[test]
fn a_server_refusal_before_original_format_allows_one_stop_without_replaying_the_error() {
    for (policy, device, field, encoding) in [
        ("dop", "@dop/coreaudio:fixture", "dsd_output", "dop"),
        (
            "bit-perfect",
            "@integer/coreaudio:fixture",
            "pcm_encoding",
            "s32le_v1",
        ),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let peer = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(std::time::Duration::from_secs(3)))
                .unwrap();
            let mut socket = tungstenite::accept(tcp).unwrap();
            let request: Value =
                serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(request[field], encoding);
            socket.send(tungstenite::Message::Text(json!({"type":"error","code":"source_unavailable","message":"source refused before format"}).to_string().into())).unwrap();
            // No format or payload: a native device cannot have opened.
        });
        let player = Player::default();
        player
            .start(
                client,
                vec!["track:fixture".into()],
                device.into(),
                0,
                policy,
            )
            .unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3);
        while player
            .worker
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|w| !w.handle.is_finished())
        {
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        peer.join().unwrap();
        let failure = player.snapshot().unwrap();
        assert_eq!(failure["status"], "error");
        assert_eq!(failure["history_confirmed"], false);
        let retired = player.halt();
        assert!(retired.is_ok(), "{policy}: {retired:?}");
        assert_eq!(player.snapshot().unwrap()["status"], "idle");
        assert_eq!(player.snapshot().unwrap()["history_confirmed"], false);
        assert!(player.worker.lock().unwrap().is_none());
    }
}

#[test]
fn worker_panics_invalidate_a_preformat_retirement_proof() {
    let player = Player::default();
    player.state.lock().unwrap().retirement_confirmed = true;
    let (commands, _received) = mpsc::sync_channel(4);
    *player.worker.lock().unwrap() = Some(Worker {
        commands,
        handle: std::thread::spawn(|| panic!("fictional worker failure")),
    });
    assert_eq!(player.halt(), Err("Arrêt audio interrompu.".into()));
    assert_eq!(player.snapshot().unwrap()["status"], "error");
}

#[test]
fn failed_original_connection_can_be_stopped_without_a_second_error() {
    for (policy, device) in [
        ("dop", "@dop/coreaudio:fixture"),
        ("bit-perfect", "@integer/coreaudio:fixture"),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        drop(listener);
        let player = Player::default();
        player
            .start(
                client,
                vec!["track:fixture".into()],
                device.into(),
                0,
                policy,
            )
            .unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3);
        while player
            .worker
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|w| !w.handle.is_finished())
        {
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        assert_eq!(player.snapshot().unwrap()["status"], "error");
        assert!(player.halt().is_ok(), "{policy}");
        assert_eq!(player.snapshot().unwrap()["status"], "idle");
        assert_eq!(player.snapshot().unwrap()["history_confirmed"], false);
    }
}

#[test]
fn missing_album_measurement_is_opt_in_and_survives_selection_retirement() {
    let player = Player::default();
    assert!(!player.state.lock().unwrap().measure_album_normalization);
    assert!(
        player
            .control("measure_album_normalization", serde_json::json!("true"))
            .is_err()
    );
    player
        .control("measure_album_normalization", serde_json::json!(true))
        .unwrap();
    player.state.lock().unwrap().clear_selection();
    assert!(player.state.lock().unwrap().measure_album_normalization);
    player
        .control("measure_album_normalization", serde_json::json!(false))
        .unwrap();
    assert!(!player.state.lock().unwrap().measure_album_normalization);
}
