use super::super::{Command, next_command as command, output::Signals};
use super::*;
use std::sync::mpsc::TryRecvError;
#[test]
fn native_fade_uses_ten_seconds_of_frames_then_exact_silence_without_changing_volume() {
    let signal = SleepSignals::default();
    signal.start();
    let mut fade = Fade::new(1000).unwrap();
    let deadline = signal.deadline.load(Ordering::Relaxed);
    let first = fade.factor(&signal, deadline - 10_000);
    assert!(first < 1. && first > 0.99);
    for _ in 1..4999 {
        fade.factor(&signal, deadline - 10_000);
    }
    assert!((fade.factor(&signal, deadline - 10_000) - 0.5).abs() < 0.001);
    for _ in 5000..10_000 {
        fade.factor(&signal, deadline - 10_000);
    }
    assert_eq!(fade.factor(&signal, deadline), 0.);
    assert_eq!(
        signal.completed.load(Ordering::Acquire),
        signal.revision.load(Ordering::Acquire)
    );
    signal.cancel();
    for _ in 0..6 {
        fade.factor(&signal, deadline);
    }
    assert_eq!(fade.factor(&signal, deadline), 1.);
}
#[test]
fn reopened_output_retains_remaining_fade_time_and_completion_requests_pause_only_once() {
    let signals = Signals::default();
    signals.sleep.start();
    let deadline = signals.sleep.deadline.load(Ordering::Relaxed);
    let mut reopened = Fade::new(1000).unwrap();
    assert!((reopened.factor(&signals.sleep, deadline - 5000) - 0.5).abs() < 0.001);
    for _ in 1..5000 {
        reopened.factor(&signals.sleep, deadline - 5000);
    }
    let (_sender, receiver) = std::sync::mpsc::channel();
    assert!(matches!(command(&receiver, &signals), Ok(Command::Pause)));
    assert!(matches!(
        command(&receiver, &signals),
        Err(TryRecvError::Empty)
    ));
    assert_eq!(reopened.factor(&signals.sleep, deadline), 0.);
}

#[test]
fn native_control_refuses_idle_and_stale_cancel_tokens_do_not_retire_a_new_fade() {
    let player = super::super::Player::default();
    assert!(
        player
            .control("sleep_fade", serde_json::json!(10_000))
            .is_err()
    );
    player.state.lock().unwrap().status = "playing";
    assert!(
        player
            .control("sleep_fade", serde_json::json!(5000))
            .is_err()
    );
    let volume = player.snapshot().unwrap()["volume"].clone();
    player
        .control("sleep_fade", serde_json::json!(10_000))
        .unwrap();
    let token = player.snapshot().unwrap()["sleep_token"].as_u64().unwrap();
    player
        .control("sleep_fade", serde_json::json!(10_000))
        .unwrap();
    player
        .control("sleep_cancel", serde_json::json!(token))
        .unwrap();
    assert_eq!(player.snapshot().unwrap()["sleep_fading"], true);
    let token = player.snapshot().unwrap()["sleep_token"].clone();
    player.control("sleep_cancel", token).unwrap();
    assert_eq!(player.snapshot().unwrap()["sleep_fading"], false);
    assert_eq!(player.snapshot().unwrap()["volume"], volume);
}
#[test]
fn explicit_transport_commands_precede_the_automatic_pause_and_cancellation_clears_it() {
    let signals = Signals::default();
    let (sender, receiver) = std::sync::mpsc::channel();
    signals.sleep.start();
    signals
        .sleep
        .complete(signals.sleep.revision.load(Ordering::Acquire));
    sender.send(Command::Resume).unwrap();
    assert!(matches!(command(&receiver, &signals), Ok(Command::Resume)));
    signals.sleep.cancel();
    assert!(matches!(
        command(&receiver, &signals),
        Err(TryRecvError::Empty)
    ));
}

#[test]
fn completion_from_a_replaced_fade_cannot_pause_the_current_timer() {
    let signal = SleepSignals::default();
    signal.start();
    let retired = signal.revision.load(Ordering::Acquire);
    signal.start();
    let current = signal.revision.load(Ordering::Acquire);
    // The old output callback finishes after the replacement reset its state.
    signal.complete(retired);
    assert!(!signal.take_completed());
    signal.complete(current);
    signal.complete(retired);
    assert!(signal.take_completed());
    assert!(!signal.take_completed());
    signal.cancel();
    signal.complete(current);
    assert!(!signal.take_completed());
}

#[test]
fn an_explicit_new_selection_retires_an_old_sleep_fade_without_requiring_a_volume_command() {
    for expired in [false, true] {
        let player = super::super::Player::default();
        player.state.lock().unwrap().status = "paused";
        player.signals.sleep.start();
        if expired {
            player.signals.sleep.deadline.store(0, Ordering::Relaxed);
        }
        let volume = player.snapshot().unwrap()["volume"].clone();
        let client = crate::network::test_support::client("http://127.0.0.1:1".into());
        // Without-effects reads the original clock before opening any device;
        // this unreachable test authority cannot reach hardware.
        let started = player.start(
            client,
            vec!["track:fixture".into()],
            String::new(),
            0,
            "without-effects",
        );
        let fading = player.snapshot().unwrap()["sleep_fading"].clone();
        if let Some(worker) = player.worker.lock().unwrap().take() {
            worker.handle.join().unwrap();
        }
        assert!(started.is_ok(), "{started:?}");
        assert_eq!(fading, false, "expired={expired}");
        assert_eq!(player.snapshot().unwrap()["volume"], volume);
        let mut reopened = Fade::new(48000).unwrap();
        for _ in 0..241 {
            reopened.factor(&player.signals.sleep, player.signals.sleep.now());
        }
        assert_eq!(
            reopened.factor(&player.signals.sleep, player.signals.sleep.now()),
            1.
        );
    }
}

#[test]
fn wake_fade_waits_for_first_pcm_and_rises_to_full_gain_without_requesting_pause() {
    let signals = Signals::default();
    signals.sleep.start_wake();
    let mut fade = Fade::new(1000).unwrap();
    assert!(signals.sleep.wake_pending());
    assert_eq!(fade.factor(&signals.sleep, 5000), 0.);
    assert!(!signals.sleep.wake_pending());
    for _ in 0..4999 {
        fade.factor(&signals.sleep, 5000);
    }
    assert!((fade.factor(&signals.sleep, 10000) - 0.5).abs() < 0.001);
    for _ in 5000..10_000 {
        fade.factor(&signals.sleep, 10000);
    }
    assert_eq!(fade.factor(&signals.sleep, 15000), 1.);
    assert!(!signals.sleep.take_completed());
    assert!(!signals.sleep.active.load(Ordering::Acquire));
}
