use super::*;

fn film() -> Snapshot {
    Snapshot {
        status: "playing".into(),
        title: 1,
        position_ms: 60_000,
        duration_ms: 90_000,
        chapter: 1,
        chapters: 3,
        ..Default::default()
    }
}
fn ask(event: Event, state: &Snapshot) -> Option<Request> {
    Controls::default().request(event, state, Instant::now())
}
fn seek(position_ms: i64) -> Option<Request> {
    Some(Request::Seek { position_ms })
}

#[test]
fn space_and_arrows_control_a_film() {
    let mut state = film();
    assert_eq!(ask(Event::Space, &state), Some(Request::Pause));
    assert_eq!(ask(Event::Left, &state), seek(50_000));
    assert_eq!(ask(Event::Right, &state), seek(70_000));
    assert_eq!(ask(Event::Up, &state), None);
    assert_eq!(ask(Event::Enter, &state), None);
    state.status = "paused".into();
    assert_eq!(ask(Event::Space, &state), Some(Request::Play));
}

#[test]
fn a_disc_menu_receives_the_arrows_and_never_a_seek() {
    for (title, duration_ms) in [(0, 30_000), (2, 0)] {
        let state = Snapshot {
            title,
            duration_ms,
            ..film()
        };
        for (event, direction) in [
            (Event::Enter, 0),
            (Event::Up, 1),
            (Event::Down, 2),
            (Event::Left, 3),
            (Event::Right, 4),
        ] {
            assert_eq!(ask(event, &state), Some(Request::Navigate { direction }));
        }
        for event in [Event::SeekTo(5), Event::NextChapter, Event::PreviousChapter] {
            assert_eq!(ask(event, &state), None);
        }
    }
}

#[test]
fn repeated_seeks_add_up_stay_inside_the_title_and_forget_an_old_target() {
    let (mut controls, state, start) = (Controls::default(), film(), Instant::now());
    let mut press =
        |event, after| controls.request(event, &state, start + Duration::from_millis(after));
    assert_eq!(press(Event::Right, 0), seek(70_000));
    assert_eq!(press(Event::Right, 200), seek(80_000));
    assert_eq!(press(Event::Right, 400), seek(90_000));
    assert_eq!(press(Event::Right, 600), seek(90_000));
    assert_eq!(press(Event::Left, 800), seek(80_000));
    assert_eq!(press(Event::Left, 5_000), seek(50_000), "observed again");
    assert_eq!(ask(Event::SeekTo(-4), &state), seek(0));
    assert_eq!(ask(Event::SeekTo(i64::MAX), &state), seek(90_000));
}

#[test]
fn chapters_stop_at_both_ends_and_a_closed_disc_asks_for_nothing() {
    let mut state = film();
    let chapter = |index| Some(Request::Chapter { index });
    assert_eq!(ask(Event::PreviousChapter, &state), chapter(0));
    assert_eq!(ask(Event::NextChapter, &state), chapter(2));
    state.chapter = 2;
    assert_eq!(ask(Event::NextChapter, &state), None);
    state.chapter = 0;
    assert_eq!(ask(Event::PreviousChapter, &state), None);
    assert_eq!(
        ask(Event::Volume(4.), &state),
        Some(Request::Volume { value: 1. })
    );
    assert_eq!(ask(Event::Volume(f64::NAN), &state), None);
    for status in ["idle", "ended", "error"] {
        state.status = status.into();
        assert_eq!(ask(Event::Space, &state), None);
    }
}

#[test]
fn the_bar_leaves_a_playing_picture_but_stays_while_paused_or_in_use() {
    let (soon, late) = (Duration::from_secs(1), Duration::from_secs(4));
    assert!(bar_visible(false, false, false, soon));
    assert!(!bar_visible(false, false, false, late));
    assert!(bar_visible(false, true, false, late));
    assert!(bar_visible(false, false, true, late));
    for idle in [soon, late] {
        assert!(
            !bar_visible(true, true, true, idle),
            "a menu is never covered"
        );
    }
}
