use super::*;
struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        Self(std::env::temp_dir().join(format!(
            "phemios-journal-{}-{}-{}",
            std::process::id(),
            now(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        )))
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn header() -> Value {
    events::header("1.2.3", &json!({"aede":"2.3.4","flaccompagnon":"3.4.5"}))
}
#[test]
fn exported_diagnostics_survive_restart_and_keep_prior_events_in_order() {
    let fixture = Fixture::new();
    {
        let mut store = Store::open(fixture.0.clone(), header()).unwrap();
        store
            .append(events::http(
                "GET",
                "/api/me/v1/playback",
                Some(503),
                Some("request_limit"),
                Duration::ZERO,
            ))
            .unwrap();
    }
    let mut store = Store::open(fixture.0.clone(), header()).unwrap();
    store
        .append(events::lifecycle("local_engine_ready"))
        .unwrap();
    let document = store.export(2, true).unwrap();
    let value: Value = serde_json::from_str(&document).unwrap();
    assert_eq!(value["format"], "phemios-diagnostics");
    assert_eq!(value["events"][1]["event"]["code"], "request_limit");
    assert_eq!(value["dropped_events"], 2);
    assert_eq!(value["incomplete"], true);
    store.clear().unwrap();
    let value: Value = serde_json::from_str(&store.export(0, false).unwrap()).unwrap();
    assert_eq!(value["events"].as_array().unwrap().len(), 1);
    assert!(!document.contains(&fixture.0.to_string_lossy().into_owned()));
}
#[test]
fn home_statistics_trace_keeps_the_route_without_private_query_values() {
    let event = events::http(
        "GET",
        "/api/me/v1/home-statistics?timezone=Private%2FLocation",
        Some(503),
        Some("personal_busy"),
        Duration::ZERO,
    );
    assert_eq!(event["route"], "/api/me/v1/home-statistics");
    assert_eq!(event["code"], "personal_busy");
    assert!(!event.to_string().contains("Private"));
}

#[test]
fn journal_rotation_keeps_three_bounded_files_and_coalesces_unchanged_audio_health() {
    let fixture = Fixture::new();
    let mut store = Store::open(fixture.0.clone(), header()).unwrap();
    let audio = events::playback(
        &json!({"status":"playing","policy":"dsp","sample_rate":48000,"underrun_frames":0,"index":0,"queue":[0,1],"repeat":"all"}),
    );
    for _ in 0..20 {
        store.append(audio.clone()).unwrap();
    }
    let value: Value = serde_json::from_str(&store.export(0, false).unwrap()).unwrap();
    assert_eq!(value["events"].as_array().unwrap().len(), 2);
    store.append(events::playback(&json!({"status":"playing","policy":"dsp","sample_rate":48000,"underrun_frames":0,"index":1,"queue":[0,1],"repeat":"all"}))).unwrap();
    let value: Value = serde_json::from_str(&store.export(0, false).unwrap()).unwrap();
    assert_eq!(
        value["events"].as_array().unwrap().len(),
        3,
        "a consumed boundary must not be coalesced with the preceding track's health"
    );
    assert_eq!(value["events"][2]["event"]["index"], 1);
    for _ in 0..12000 {
        store
            .append(events::http(
                "GET",
                "/api/me/v1/playback",
                Some(200),
                None,
                Duration::ZERO,
            ))
            .unwrap();
    }
    let entries: Vec<_> = fs::read_dir(&fixture.0)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(entries.len(), 4);
    assert_eq!(
        entries
            .iter()
            .filter(|path| path
                .extension()
                .is_some_and(|extension| extension == "jsonl"))
            .count(),
        3
    );
    for index in 0..FILES {
        assert!(fs::metadata(store.path(index)).unwrap().len() <= FILE_LIMIT);
    }
    assert!(store.export(0, false).is_ok());
}
#[test]
fn asynchronous_export_includes_earlier_accepted_events_and_clear_is_ordered() {
    let fixture = Fixture::new();
    let journal = Journal::open(fixture.0.clone(), header()).unwrap();
    journal.record(events::lifecycle("frontend_error"));
    let exported = journal.export().unwrap();
    assert!(exported.contains("frontend_error"));
    journal.clear().unwrap();
    assert!(!journal.export().unwrap().contains("frontend_error"));
}
#[cfg(unix)]
#[test]
fn diagnostic_files_never_follow_symlinks_or_erase_unrelated_files() {
    use std::os::unix::fs::{PermissionsExt, symlink};
    let fixture = Fixture::new();
    fs::create_dir_all(&fixture.0).unwrap();
    fs::set_permissions(&fixture.0, fs::Permissions::from_mode(0o700)).unwrap();
    let retained = fixture.0.join("retained.txt");
    fs::write(&retained, "retained").unwrap();
    symlink(&retained, fixture.0.join("diagnostic-0.jsonl")).unwrap();
    assert!(Store::open(fixture.0.clone(), header()).is_err());
    assert_eq!(fs::read_to_string(retained).unwrap(), "retained");
}

#[test]
fn an_incomplete_crash_record_keeps_earlier_diagnostics_and_reports_the_gap() {
    let fixture = Fixture::new();
    let mut store = Store::open(fixture.0.clone(), header()).unwrap();
    store
        .append_at(events::lifecycle("local_engine_failed"), 42)
        .unwrap();
    let mut file = OpenOptions::new().append(true).open(store.path(0)).unwrap();
    file.write_all(br#"{"at":43,"event":{"private":"secret""#)
        .unwrap();
    let original = fs::read(store.path(0)).unwrap();
    let document = store.export(0, false).unwrap();
    let value: Value = serde_json::from_str(&document).unwrap();
    assert_eq!(value["skipped_records"], 1);
    assert_eq!(value["incomplete"], true);
    assert_eq!(value["events"][1]["at"], 42);
    assert!(!document.contains("secret"));
    assert_eq!(fs::read(store.path(0)).unwrap(), original);
    store.clear().unwrap();
}
#[test]
fn a_full_event_queue_drops_summaries_instead_of_waiting_for_storage() {
    let (sender, _receiver) = mpsc::sync_channel(1);
    let journal = Journal {
        sender,
        dropped: Arc::default(),
        failed: Arc::default(),
    };
    for _ in 0..3 {
        journal.record(events::lifecycle("startup"));
    }
    assert_eq!(journal.status()["dropped"], 2);
    assert!(journal.flush().is_err());
}

#[test]
fn a_second_instance_cannot_rotate_or_erase_an_active_journal() {
    let fixture = Fixture::new();
    let mut first = Store::open(fixture.0.clone(), header()).unwrap();
    first.append(events::lifecycle("frontend_error")).unwrap();
    assert!(Store::open(fixture.0.clone(), header()).is_err());
    assert!(first.export(0, false).unwrap().contains("frontend_error"));
    drop(first);
    assert!(
        Store::open(fixture.0.clone(), header())
            .unwrap()
            .export(0, false)
            .unwrap()
            .contains("frontend_error")
    );
}

#[test]
fn the_live_tail_stays_bounded_updates_after_writes_and_retires_cleared_entries() {
    let fixture = Fixture::new();
    let mut store = Store::open(fixture.0.clone(), header()).unwrap();
    let first = store.tail().unwrap();
    for at in 1..=350 {
        store
            .append_at(events::lifecycle("frontend_error"), at)
            .unwrap();
    }
    let tail = store.tail().unwrap();
    assert!(tail["revision"].as_u64().unwrap() > first["revision"].as_u64().unwrap());
    let entries = tail["entries"].as_array().unwrap();
    assert_eq!(entries.len(), 200);
    assert_eq!(entries[0]["at"], 151);
    assert_eq!(entries.last().unwrap()["at"], 350);
    assert_eq!(store.tail().unwrap(), tail);
    store.clear().unwrap();
    let cleared = store.tail().unwrap();
    assert!(cleared["revision"].as_u64().unwrap() > tail["revision"].as_u64().unwrap());
    assert_eq!(cleared["entries"].as_array().unwrap().len(), 1);
    assert!(!cleared.to_string().contains("frontend_error"));
}
