use super::*;
pub(crate) fn clip(name: &str, start: i64, duration: i64) -> Clip {
    Clip {
        name: name.into(),
        start,
        duration,
        trimmed: false,
    }
}
fn programme(clips: Vec<Clip>, chapters: &[i64]) -> Programme {
    Programme {
        clips,
        chapters: chapters.into(),
        audios: vec![],
        subtitles: vec![],
    }
}
#[test]
fn positions_cross_clips_and_return_to_the_same_time() {
    let film = programme(
        vec![clip("00001", 0, 60_000), clip("00002", 5_000, 30_000)],
        &[0, 40_000, 70_000],
    );
    assert_eq!(film.duration(), 90_000);
    assert_eq!(film.locate(59_999), (0, 59_999));
    assert_eq!(film.locate(60_000), (1, 5_000));
    assert_eq!(film.locate(90_000), (1, 35_000));
    for position in [0, 1, 59_999, 60_000, 75_500, 90_000] {
        let (clip, time) = film.locate(position);
        assert_eq!(film.position(clip, time), position);
    }
    // The decoder may report a moment before the start or past the end of the played part.
    assert_eq!(film.position(1, 0), 60_000);
    assert_eq!(film.position(1, 99_000), 90_000);
    assert_eq!(
        [0, 39_999, 40_000, 89_000].map(|p| film.chapter(p)),
        [0, 0, 1, 2]
    );
}
#[test]
fn the_longest_programme_opens_first() {
    let disc = Disc {
        programmes: [10, 90, 90, 30]
            .map(|s| programme(vec![clip("00001", 0, s * 1000)], &[0]))
            .into(),
        unreadable: 0,
    };
    assert_eq!(disc.longest(), 1);
}
#[test]
fn descriptions_cannot_name_other_files_or_impossible_times() {
    let valid = Disc {
        programmes: vec![programme(vec![clip("00001", 0, 60_000)], &[0, 30_000])],
        unreadable: 0,
    };
    valid.validate().unwrap();
    let edits: [fn(&mut Programme); 8] = [
        |p| p.clips[0].name = "../01".into(),
        |p| p.clips[0].name = "000001".into(),
        |p| p.clips[0].duration = 0,
        |p| p.clips[0].start = -1,
        |p| p.clips.clear(),
        |p| p.chapters = vec![],
        |p| p.chapters = vec![0, 60_000],
        |p| p.chapters = vec![0, 30_000, 10_000],
    ];
    for edit in edits {
        let mut disc = valid.clone();
        edit(&mut disc.programmes[0]);
        assert!(disc.validate().is_err());
    }
    let mut empty = valid;
    empty.programmes.clear();
    assert!(empty.validate().is_err());
}
