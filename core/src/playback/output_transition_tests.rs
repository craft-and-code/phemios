use super::*;
use std::cell::Cell;

#[test]
fn native_pause_waits_for_the_rendered_fade_and_its_playback_deadline() {
    let clock = Cell::new(0);
    suspend(
        || Ok(clock.get() >= 18),
        || clock.set(clock.get() + 1),
        || {
            assert!(
                clock.get() >= 18,
                "native suspension truncated the five-ms fade in the queued buffer"
            );
            Ok(())
        },
    )
    .unwrap();
    assert_eq!(clock.get(), 18);
}

#[test]
fn a_failed_or_timed_out_fade_is_not_reported_as_a_successful_native_pause() {
    let called = Cell::new(false);
    assert_eq!(
        suspend(
            || Err("callback unavailable".into()),
            || panic!("failed"),
            || {
                called.set(true);
                Ok(())
            }
        ),
        Err("callback unavailable".into())
    );
    assert!(!called.get());
}

#[test]
fn rendered_silence_cannot_skip_the_predicted_playback_of_the_previous_fade() {
    use std::time::Duration;
    let state = Quiescence::default();
    state.request();
    let ms = Duration::from_millis;
    state.observe(
        ms(5),
        Rendered {
            audio: true,
            silent_tail: true,
        },
        true,
        ms(8),
        ms(5),
    );
    assert!(!state.ready(ms(17)));
    assert!(state.ready(ms(18)));
    state.observe(
        ms(6),
        Rendered {
            audio: false,
            silent_tail: true,
        },
        true,
        ms(0),
        ms(1),
    );
    assert!(
        !state.ready(ms(17)),
        "a later zero-only callback cannot erase the older queued tail"
    );
    state.request();
    assert!(
        !state.ready(ms(19)),
        "a new pause needs its own callback observation"
    );
}

#[test]
fn unpaused_or_non_silent_callbacks_cannot_acknowledge_a_pause() {
    use std::time::Duration;
    let state = Quiescence::default();
    for (paused, silent_tail) in [(false, true), (true, false)] {
        state.observe(
            Duration::ZERO,
            Rendered {
                audio: false,
                silent_tail,
            },
            paused,
            Duration::ZERO,
            Duration::ZERO,
        );
        assert!(!state.ready(Duration::from_secs(1)));
    }
}
