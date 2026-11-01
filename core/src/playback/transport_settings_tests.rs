use super::*;
#[test]
fn pcm_ramp_is_default_five_bounded_retained_and_unavailable_for_original_dsd() {
    let player = Player::default();
    assert_eq!(player.snapshot().unwrap()["ramp_ms"], 5);
    for ms in [0, 5, 100] {
        player.control("ramp_ms", json!(ms)).unwrap();
        player.state.lock().unwrap().clear_selection();
        assert_eq!(player.snapshot().unwrap()["ramp_ms"], ms);
    }
    for value in [
        Value::Null,
        json!(-1),
        json!(101),
        json!(1.5),
        json!("5"),
        json!({}),
        json!([]),
    ] {
        assert!(player.control("ramp_ms", value).is_err());
        assert_eq!(player.snapshot().unwrap()["ramp_ms"], 100);
    }
    let (commands, receiver) = std::sync::mpsc::sync_channel(1);
    let handle = std::thread::spawn(move || {
        let _ = receiver.recv();
    });
    *player.worker.lock().unwrap() = Some(Worker { commands, handle });
    player.state.lock().unwrap().policy = Policy::Dop;
    assert!(player.control("ramp_ms", json!(0)).is_err());
    assert_eq!(player.snapshot().unwrap()["ramp_ms"], 100);
    player.halt().unwrap();
}
#[test]
fn opened_transport_keeps_its_ramp_until_a_new_output_is_prepared() {
    let player = Player::default();
    player.control("ramp_ms", json!(100)).unwrap();
    let captured = player.signals.ramp_ms.load(Ordering::Acquire);
    let mut old = transport::Transport::with_ramp_ms(8000, Arc::default(), captured).unwrap();
    old.fade_in();
    player.control("ramp_ms", json!(0)).unwrap();
    assert_eq!(
        old.sample(
            Some(crate::playback::bus_test_support::stereo([0.5; 2])),
            false
        ),
        crate::playback::bus_test_support::stereo([0.; 2])
    );
    let mut next = transport::Transport::with_ramp_ms(
        8000,
        Arc::default(),
        player.signals.ramp_ms.load(Ordering::Acquire),
    )
    .unwrap();
    next.fade_in();
    assert_eq!(
        next.sample(
            Some(crate::playback::bus_test_support::stereo([0.5; 2])),
            false
        ),
        crate::playback::bus_test_support::stereo([0.5; 2])
    );
}
