use super::*;
const ID: &str = "01234567-89ab-cdef-0123-456789abcdef";
#[test]
fn jobs_escape_bundle_paths_and_keep_only_an_opaque_wakeup_id() {
    let text = document(
        Path::new("/Applications/Music & <Sound>.app"),
        ID,
        "example.alarm",
        "server",
        &[2026, 11, 4, 7, 30],
    )
    .unwrap();
    assert!(text.contains("Music &amp; &lt;Sound&gt;.app"));
    assert!(text.contains("/usr/bin/open"));
    assert!(text.contains("--phemios-alarm"));
    assert!(!text.contains("password"));
    assert!(!text.contains("/bin/sh"));
    assert!(
        document(
            Path::new("/Applications/Test.app"),
            "../../escape",
            "label",
            "server",
            &[2026, 11, 4, 7, 30]
        )
        .is_err()
    );
    assert!(
        document(
            Path::new("/Applications/Test.app"),
            ID,
            "label",
            "server",
            &[2026, 13, 4, 7, 30]
        )
        .is_err()
    );
}
#[test]
fn startup_requires_a_bundle_and_an_exact_validated_id() {
    assert_eq!(
        bundle(Path::new("/Applications/Test.app/Contents/MacOS/phemios")),
        Some(Path::new("/Applications/Test.app"))
    );
    assert!(bundle(Path::new("/tmp/target/debug/phemios")).is_none());
    assert_eq!(
        wake_id(["phemios", "--phemios-alarm", ID].map(Into::into)),
        Some(ID.into())
    );
    assert!(wake_id(["phemios", "--phemios-alarm", "--arbitrary"].map(Into::into)).is_none());
    assert!(wake_id(["phemios", "--phemios-alarm"].map(Into::into)).is_none());
}

#[test]
fn startup_source_never_accepts_an_arbitrary_authority_or_path() {
    assert_eq!(
        wake_source(["phemios", "--phemios-alarm-source", "local"].map(Into::into)),
        Some("local".into())
    );
    assert!(
        wake_source(["phemios", "--phemios-alarm-source", "https://other"].map(Into::into))
            .is_none()
    );
}

#[test]
fn native_deadlines_retain_the_minute_precision_and_minimum_startup_allowance() {
    let now = 1_800_000u128;
    assert!(valid_deadline(now, 1_860_000));
    assert!(!valid_deadline(now, 1_830_000));
    assert!(!valid_deadline(now, 1_860_001));
    assert!(!valid_deadline(now, 1_800_000));
    assert!(valid_deadline(now, 1_800_000 + 360 * 86_400_000));
    assert!(!valid_deadline(now, 1_800_000 + 360 * 86_400_000 + 60_000));
}
