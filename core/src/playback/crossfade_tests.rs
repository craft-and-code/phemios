use super::*;

#[test]
fn removed_preload_candidate_never_opens_an_empty_stream_reference() {
    let state = Mutex::new(State {
        status: "playing",
        index: 0,
        total: 2,
        queue: vec![0, 1],
        tracks: vec!["track:current".into(), "track:successor".into()],
        ..State::default()
    });
    // Capture the successor, then apply the allowed concurrent non-current edit
    // before the producer opens a source for that captured slot.
    let candidate = state.lock().unwrap().queue[1];
    assert!(matches!(
        super::super::removal::edit(&mut state.lock().unwrap(), candidate, false).unwrap(),
        super::super::removal::Outcome::Keep
    ));
    assert_eq!(preload_reference(&state, candidate).unwrap(), None);
    assert_eq!(preload_reference(&state, usize::MAX).unwrap(), None);
    assert_eq!(
        preload_reference(&state, 0).unwrap(),
        Some("track:current".into())
    );
}

#[test]
fn stored_fade_never_mixes_without_dsp_and_zero_is_gapless() {
    assert_eq!(fade_duration(super::super::Policy::WithoutEffects, 5000), 0);
    assert_eq!(fade_duration(super::super::Policy::Dsp, 0), 0);
    assert_eq!(fade_duration(super::super::Policy::Dsp, 5000), 5000);
}

#[test]
fn a_failed_inaudible_preload_is_retained_until_its_turn() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let _ = ws.read().unwrap();
        ws.send(tungstenite::Message::Text(
            serde_json::json!({"type":"error", "error":{"message":"next file unavailable"}})
                .to_string()
                .into(),
        ))
        .unwrap();
    });
    let mut next = Voice::open(
        &client,
        "track:unavailable".into(),
        1,
        (
            48000,
            super::super::Policy::WithoutEffects,
            Default::default(),
            false,
        ),
        0,
        1,
    );
    let deadline = Instant::now() + Duration::from_secs(3);
    let result = loop {
        let result = next.poll_preload();
        if result.is_err() || next.failure.is_some() || Instant::now() >= deadline {
            break result;
        }
        std::thread::sleep(Duration::from_millis(2));
    };
    server.join().unwrap();
    assert!(
        result.is_ok(),
        "an inaudible failure must not abort current output: {result:?}"
    );
    assert!(next.failure.is_some());
    assert!(next.start.is_none());
    assert!(
        next.poll().is_err(),
        "failure is still reported when this visit becomes current"
    );
    assert!(
        next.finish().is_ok(),
        "cancelling an inaudible failed visit must not turn Stop into an error"
    );
    assert!(next.retire().unwrap());
    next.start = Some(0);
    assert!(
        next.poll_preload().is_err(),
        "an already scheduled voice must not hide its failure as an inaudible preload"
    );
    assert!(
        next.finish().is_err(),
        "audible visit failures remain errors"
    );
}

#[test]
fn cancelling_a_failed_preload_does_not_depend_on_polling_its_error_first() {
    let mut outcomes = Vec::new();
    for retiring in [false, true] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let server = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            let _ = ws.read().unwrap();
            ws.send(tungstenite::Message::Text(
                serde_json::json!({"type":"error","message":"future track refused"})
                    .to_string()
                    .into(),
            ))
            .unwrap();
        });
        let mut next = Voice::open(
            &client,
            "track:future".into(),
            1,
            (
                48000,
                super::super::Policy::WithoutEffects,
                Default::default(),
                false,
            ),
            0,
            1,
        );
        server.join().unwrap();
        assert!(next.start.is_none());
        assert_eq!(next.supplied, 0);
        assert!(
            next.failure.is_none(),
            "the mixer has not polled the pending failure"
        );
        let result = if retiring {
            let deadline = Instant::now() + Duration::from_secs(3);
            loop {
                match next.retire() {
                    Ok(true) => break Ok(()),
                    Ok(false) if Instant::now() < deadline => {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Ok(false) => break Err("retirement did not finish".to_owned()),
                    Err(error) => break Err(error),
                }
            }
        } else {
            next.finish()
        };
        outcomes.push((retiring, result));
    }
    assert!(
        outcomes.iter().all(|(_, result)| result.is_ok()),
        "unplayed cleanup must not depend on the producer polling first: {outcomes:?}"
    );
}

#[test]
fn speaker_group_cleanup_does_not_jump_to_a_removed_preload() {
    let state = Mutex::new(State {
        queue: vec![0, 1, 2],
        tracks: vec![
            "track:old".into(),
            "track:removed".into(),
            "track:live".into(),
        ],
        index: 0,
        total: 3,
        ..State::default()
    });
    let result = finish_visit(
        Ok(None),
        || {
            super::super::removal::edit(&mut state.lock().unwrap(), 1, false)?;
            Ok(())
        },
        &state,
    )
    .unwrap();
    let mut queue = super::super::queue::Queue::new(3, 0);
    let live = state.lock().unwrap();
    queue.synchronize(&live.queue, false, 3).unwrap();
    match result {
        None => assert!(queue.advance("off", true)),
        Some(Command::Jump(index)) => assert!(
            queue.jump(index),
            "a removed preload cannot be an automatic jump target"
        ),
        _ => panic!("unexpected completion"),
    }
    assert_eq!(queue.index(), 2);
}

#[test]
fn natural_speaker_group_end_follows_reorder_repeat_and_cleanup_failure() {
    let mut queue = super::super::queue::Queue::new(3, 0);
    let mut order = vec![0, 1, 2];
    let state = Mutex::new(State::default());
    let action = finish_visit(
        Ok(None),
        || {
            order.swap(1, 2);
            Ok(())
        },
        &state,
    )
    .unwrap();
    assert!(action.is_none());
    queue.synchronize(&order, true, 3).unwrap();
    assert!(queue.advance("one", true));
    assert_eq!(queue.index(), 0);
    assert!(queue.advance("off", true));
    assert_eq!(queue.index(), 2);
    assert!(matches!(
        finish_visit(Ok(Some(Command::Jump(1))), || Ok(()), &state).unwrap(),
        Some(Command::Jump(1))
    ));
    assert!(finish_visit(Ok(None), || Err("cleanup failed".into()), &state).is_err());
}

#[test]
fn a_failed_pcm_preparation_with_confirmed_retirement_does_not_require_an_extra_stop() {
    let player = super::super::Player::default();
    let result = finish_visit(
        Err("temporary source failure".into()),
        || Ok(()),
        &player.state,
    );
    {
        let mut state = player.state.lock().unwrap();
        state.status = "error";
        state.error = result.err().unwrap();
    }
    let (commands, _received) = std::sync::mpsc::sync_channel(4);
    *player.worker.lock().unwrap() = Some(super::super::Worker {
        commands,
        handle: std::thread::spawn(|| {}),
    });
    assert!(
        player.halt().is_ok(),
        "cleanup was confirmed; the next Play must not consume the same error again"
    );
}

#[test]
fn a_primary_pcm_failure_does_not_hide_an_independent_retirement_failure() {
    let state = Mutex::new(State::default());
    let failure = finish_visit(
        Err("source failed".into()),
        || Err("retirement failed".into()),
        &state,
    )
    .err()
    .unwrap();
    assert!(failure.contains("source failed"));
    assert!(failure.contains("retirement failed"));
}
