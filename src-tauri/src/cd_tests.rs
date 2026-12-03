use super::*;
#[test]
fn ejection_does_not_interrupt_a_disc_that_started_after_the_ui_was_rendered() {
    for status in ["connecting", "playing"] {
        let playing = json!({"source":"cd", "cd_disc":"fixture", "status":status});
        assert!(require_eject_idle(&playing, Some("fixture"), false).is_err());
        assert!(require_eject_idle(&playing, Some("other-drive"), false).is_ok());
        assert!(require_eject_idle(&playing, None, false).is_ok());
    }
    for status in ["paused", "ended", "idle", "error"] {
        assert!(
            require_eject_idle(
                &json!({"source":"cd", "cd_disc":"fixture", "status":status}),
                Some("fixture"),
                false,
            )
            .is_ok()
        );
    }
    assert!(
        require_eject_idle(
            &json!({"source":"aede", "status":"playing"}),
            Some("fixture"),
            false,
        )
        .is_ok()
    );
}

#[test]
fn ejection_rechecks_a_dvd_that_started_while_native_routing_was_busy() {
    let idle = json!({"source":"catalogue", "status":"idle"});
    assert!(require_eject_idle(&idle, None, false).is_ok());
    assert!(require_eject_idle(&idle, None, true).is_err());
    assert!(require_eject_idle(&idle, Some("old-audio-disc"), true).is_err());
}
