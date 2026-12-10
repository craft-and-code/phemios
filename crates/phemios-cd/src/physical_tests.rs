use super::*;
fn media(path: &str) -> cd_da_reader::DriveInfo {
    cd_da_reader::DriveInfo {
        path: path.into(),
        has_audio_cd: true,
    }
}
fn named(path: &str, name: &str) -> Source {
    Source {
        path: "dr:IOService:/Example/Writer".into(),
        name: name.into(),
        media: Some(path.into()),
        cd_candidate: false,
    }
}
#[test]
fn readable_media_keeps_its_hardware_name_when_writer_enumeration_omits_it() {
    let rows = merge(Vec::new(), vec![media("disk6")], |path| {
        Some(named(path, "ASUS SDRW-08U7M-U"))
    });
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "ASUS SDRW-08U7M-U");
    assert!(rows[0].path.starts_with("dr:IOService:/"));
    assert_eq!(rows[0].media.as_deref(), Some("disk6"));
}
#[test]
fn an_already_named_writer_is_never_duplicated_or_re_resolved() {
    let rows = merge(vec![named("disk6", "Writer")], vec![media("disk6")], |_| {
        panic!("already identified")
    });
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Writer");
}
#[test]
fn unknown_hardware_retains_an_explicit_generic_readable_source() {
    let rows = merge(Vec::new(), vec![media("disk6")], |_| None);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Lecteur CD 1");
    assert_eq!(rows[0].path, "disk6");
    assert_eq!(rows[0].media.as_deref(), Some("disk6"));
}

#[test]
fn a_writer_with_pending_media_status_is_updated_in_place_not_duplicated() {
    let mut empty = named("disk6", "Writer");
    empty.media = None;
    let rows = merge(vec![empty], vec![media("disk6")], |path| {
        Some(named(path, "ASUS Writer"))
    });
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "ASUS Writer");
    assert_eq!(rows[0].media.as_deref(), Some("disk6"));
}
#[test]
fn mismatched_metadata_cannot_redirect_a_readable_source() {
    let rows = merge(Vec::new(), vec![media("disk6")], |_| {
        Some(named("disk7", "Other"))
    });
    assert_eq!(rows[0].name, "Lecteur CD 1");
    assert_eq!(rows[0].path, "disk6");
}

#[test]
fn empty_hardware_remains_visible_when_disc_recording_and_media_are_absent() {
    let mut empty = named("disk6", "ASUS Writer");
    empty.media = None;
    let rows = supplement(Vec::new(), vec![empty]);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "ASUS Writer");
    assert!(rows[0].media.is_none());
    assert!(rows[0].path.starts_with("dr:IOService:/"));
}

#[test]
fn hardware_supplement_preserves_primary_names_and_avoids_duplicate_optical_drives() {
    let mut primary = named("disk6", "Primary Writer");
    primary.media = None;
    let rows = supplement(vec![primary], vec![named("disk6", "Hardware Writer")]);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Primary Writer");
    assert_eq!(rows[0].media.as_deref(), Some("disk6"));
    let mut other = named("disk6", "Other registry label");
    other.path = "dr:IOService:/Other/Optical".into();
    let rows = supplement(rows, vec![other]);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Primary Writer");
}

#[test]
fn optical_inventory_keeps_dvd_and_empty_drives_but_only_cd_candidates_admit_toc_reads() {
    let mut empty = named("disk8", "Empty optical drive");
    empty.path = "dr:IOService:/Example/Empty".into();
    empty.media = None;
    let mut dvd = named("disk7", "DVD reader");
    dvd.path = "dr:IOService:/Example/Dvd".into();
    let mut data_cd = named("disk9", "Data CD reader");
    data_cd.path = "dr:IOService:/Example/DataCd".into();
    let rows = merge(
        vec![named("disk6", "Audio CD reader"), dvd, empty, data_cd],
        vec![
            media("disk6"),
            cd_da_reader::DriveInfo {
                path: "disk9".into(),
                has_audio_cd: false,
            },
        ],
        |_| panic!("already identified"),
    );
    assert_eq!(rows.len(), 4);
    assert_eq!(rows[0].cd_media(), Some("disk6"));
    assert_eq!(rows[1].media.as_deref(), Some("disk7"));
    assert_eq!(rows[1].cd_media(), None);
    assert_eq!(rows[2].cd_media(), None);
    assert_eq!(rows[3].media.as_deref(), Some("disk9"));
    // A native CD candidate remains probeable even when its initial TOC read failed.
    assert_eq!(rows[3].cd_media(), Some("disk9"));
    // A previous audio CD is not evidence that the newly scanned medium is still audio.
    let mut replaced = named("disk6", "Replaced disc");
    replaced.cd_candidate = true;
    let replaced = merge(vec![replaced], vec![], |_| panic!("no audio medium"));
    assert_eq!(replaced[0].media.as_deref(), Some("disk6"));
    assert_eq!(replaced[0].cd_media(), None);
}

#[test]
fn a_failed_hardware_inventory_cannot_be_reported_as_a_successful_empty_scan() {
    assert!(native_inventory(Ok(vec![]), Err("registry unavailable".into())).is_err());
    assert!(
        native_inventory(
            Ok(vec![named("disk6", "Known reader")]),
            Err("registry unavailable".into())
        )
        .is_err()
    );
    assert!(native_inventory(Err("writer discovery failed".into()), Ok(vec![])).is_err());
    assert!(native_inventory(Ok(vec![]), Ok(vec![])).unwrap().is_empty());
    let rows = native_inventory(
        Err("writer discovery failed".into()),
        Ok(vec![named("disk6", "Hardware reader")]),
    )
    .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Hardware reader");
    let rows = native_inventory(
        Ok(vec![named("disk6", "Primary reader")]),
        Ok(vec![named("disk6", "Hardware reader")]),
    )
    .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].name, "Primary reader");
}
