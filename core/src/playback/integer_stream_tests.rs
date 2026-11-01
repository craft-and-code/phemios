use super::*;
#[test]
fn integer_device_identity_cannot_fall_through_to_an_ordinary_or_dsd_output() {
    assert_eq!(
        device("@integer/coreaudio:fixture").unwrap(),
        "coreaudio:fixture"
    );
    for invalid in [
        "",
        "coreaudio:fixture",
        "@dop/coreaudio:fixture",
        "@integer/wasapi:fixture",
        "@integer/coreaudio:",
        "@integer/coreaudio:bad\n",
    ] {
        assert!(device(invalid).is_err());
    }
}

#[test]
fn final_history_releases_queued_controls_to_the_actor_without_reusing_the_closed_socket() {
    let (tx, rx) = std::sync::mpsc::channel();
    tx.send(Command::Seek(1250, 7)).unwrap();
    let mut pending = None;
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Seek(1250, 7))
    ));
    tx.send(Command::Resume).unwrap();
    pending = Some(Command::Stop);
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Stop)
    ));
    assert!(matches!(rx.try_recv(), Ok(Command::Resume)));
    assert!(completed_command(&mut pending, &rx).is_none());
    drop(tx);
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Stop)
    ));
}
