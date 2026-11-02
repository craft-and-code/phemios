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
