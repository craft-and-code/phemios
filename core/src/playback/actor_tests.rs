use super::*;
#[test]
fn album_queues_reuse_one_output_without_enabling_dsp() {
    assert!(continuous_queue(super::super::Policy::WithoutEffects, 2));
    assert!(continuous_queue(super::super::Policy::Dsp, 1));
    assert!(continuous_queue(super::super::Policy::WithoutEffects, 1));
    assert!(!continuous_queue(super::super::Policy::Dop, 2));
}

#[test]
fn previous_and_next_prepare_the_actual_paused_occurrence_at_zero_without_restarting_audio() {
    for (backwards, start, expected) in [(false, 1200, 1), (true, 1200, 2), (true, 4000, 0)] {
        let state = Mutex::new(State {
            status: "paused",
            tracks: vec!["track:a".into(), "track:b".into(), "track:c".into()],
            total: 3,
            queue: vec![2, 0, 1],
            index: 0,
            reference: "track:a".into(),
            position: start,
            duration: Some(90000),
            repeat: "off",
            ..State::default()
        });
        let mut queue = super::super::queue::Queue::new(3, 0);
        synchronize(&mut queue, &state).unwrap();
        let mut position = start;
        let mut paused = false;
        step_queue(&mut queue, &state, &mut position, &mut paused, backwards).unwrap();
        assert!(paused, "navigation must retain Pause");
        assert_eq!(position, 0);
        let snapshot = state.lock().unwrap();
        assert_eq!(snapshot.status, "paused");
        assert_eq!(snapshot.index, expected);
        assert_eq!(snapshot.reference, snapshot.tracks[expected]);
        assert_eq!(snapshot.position, 0);
        assert_eq!(snapshot.duration, None);
    }
}
