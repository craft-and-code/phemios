use super::*;
struct NoIo;
impl AudioSectorReader for NoIo {
    type Error = std::io::Error;
    fn read_audio_sectors(&self, _: u32, _: u32) -> Result<Vec<u8>, Self::Error> {
        panic!("TOC inspection must not decode audio");
    }
}
fn toc() -> Toc {
    Toc {
        first_track: 3,
        last_track: 7,
        leadout_lba: 300,
        tracks: vec![
            cd_da_reader::Track {
                number: 3,
                start_lba: 0,
                start_msf: (0, 2, 0),
                is_audio: true,
            },
            cd_da_reader::Track {
                number: 7,
                start_lba: 150,
                start_msf: (0, 4, 0),
                is_audio: true,
            },
        ],
    }
}
fn inspect(t: &Toc) -> Result<Disc, String> {
    Disc::inspect(
        &NoIo,
        t,
        "disk9".into(),
        "0000000000000001".into(),
        Arc::default(),
    )
}
#[test]
fn audio_track_numbers_durations_and_references_come_from_the_disc() {
    let disc = inspect(&toc()).unwrap();
    assert_eq!(
        disc.tracks.iter().map(|t| t.number).collect::<Vec<_>>(),
        [3, 7]
    );
    assert_eq!(disc.tracks[0].duration_ms(), 2000);
    assert!(disc.track("track:cd/0000000000000001/7").is_ok());
    assert!(disc.track("track:cd/0000000000000002/7").is_err());
    assert!(disc.track("track:cd/0000000000000001/1").is_err());
    let mut changed = toc();
    changed.leadout_lba += 1;
    assert!(!disc.matches(&changed));
}
#[test]
fn malformed_and_data_only_discs_are_not_audio_selections() {
    for mode in 0..6 {
        let mut t = toc();
        match mode {
            0 => t.tracks[1].number = 3,
            1 => t.tracks[1].start_lba = 0,
            2 => t.leadout_lba = 150,
            3 => t.tracks.iter_mut().for_each(|t| t.is_audio = false),
            4 => t.first_track = 1,
            _ => t.leadout_lba = u32::MAX,
        };
        assert!(inspect(&t).is_err(), "mode {mode}");
    }
}
#[test]
fn cd_extra_data_session_gap_is_excluded_using_upstream_bounds() {
    let t = Toc {
        first_track: 1,
        last_track: 2,
        leadout_lba: 15000,
        tracks: vec![
            cd_da_reader::Track {
                number: 1,
                start_lba: 0,
                start_msf: (0, 2, 0),
                is_audio: true,
            },
            cd_da_reader::Track {
                number: 2,
                start_lba: 12000,
                start_msf: (2, 42, 0),
                is_audio: false,
            },
        ],
    };
    let disc = inspect(&t).unwrap();
    assert_eq!(disc.tracks.len(), 1);
    assert_eq!(disc.tracks[0].frames, 600 * 588);
}
#[test]
fn unknown_disc_tokens_never_open_caller_supplied_paths() {
    let library = Library::default();
    assert!(library.disc("/dev/disk0").is_err());
}

#[test]
fn physical_cdtext_names_follow_toc_numbers_without_changing_audio_or_references() {
    let mut disc = inspect(&toc()).unwrap();
    let reference = disc.reference(3);
    let mut rows = vec![(None, None); 8];
    rows[0] = (Some("Live".into()), Some("Ensemble".into()));
    rows[3] = (Some("First movement".into()), None);
    rows[7] = (Some("Finale".into()), Some("Guest".into()));
    disc.text = cdtext::Text::rows(rows, &disc.tracks);
    assert_eq!(disc.title(), Some("Live"));
    assert_eq!(disc.performer(), Some("Ensemble"));
    assert_eq!(
        disc.track_names(3),
        (Some("First movement"), Some("Ensemble"))
    );
    assert_eq!(disc.track_names(7), (Some("Finale"), Some("Guest")));
    assert_eq!(disc.track_names(1), (None, None));
    assert_eq!(disc.reference(3), reference);
    assert_eq!(disc.tracks[0].duration_ms(), 2000);
    assert!(disc.matches(&toc()));
}

#[test]
fn unavailable_optional_text_never_changes_the_admitted_audio_layout_or_references() {
    let mut disc = inspect(&toc()).unwrap();
    let tracks = disc.tracks.clone();
    let reference = disc.reference(7);
    disc.text = cdtext::Text::read("not-an-optical-device", &disc.tracks);
    assert_eq!(disc.title(), None);
    assert_eq!(disc.track_names(7), (None, None));
    assert_eq!(disc.tracks, tracks);
    assert_eq!(disc.reference(7), reference);
    assert!(disc.matches(&toc()));
}

#[test]
fn identification_toc_uses_audio_leadout_with_msf_offset_and_rejects_unusual_numbers() {
    assert!(inspect(&toc()).unwrap().identification_toc().is_none());
    let mut normal = toc();
    normal.first_track = 1;
    normal.last_track = 2;
    normal.tracks[0].number = 1;
    normal.tracks[1].number = 2;
    assert_eq!(
        inspect(&normal).unwrap().identification_toc(),
        Some(vec![1, 2, 450, 150, 300])
    );
    normal.leadout_lba = 15000;
    normal.tracks[1].start_lba = 12000;
    normal.tracks[1].is_audio = false;
    assert_eq!(
        inspect(&normal).unwrap().identification_toc(),
        Some(vec![1, 1, 750, 150])
    );
}

#[test]
fn a_cd_removed_or_replaced_during_metadata_lookup_cannot_be_published() {
    let mut changed = toc();
    changed.leadout_lba += 150;
    assert!(inspect(&toc()).unwrap().confirm_toc(Ok(changed)).is_err());
    assert!(
        inspect(&toc())
            .unwrap()
            .confirm_toc(Err("drive removed".into()))
            .is_err()
    );
    let disc = inspect(&toc()).unwrap().confirm_toc(Ok(toc())).unwrap();
    assert_eq!(disc.token, "0000000000000001");
    assert!(disc.matches(&toc()));
}
