use super::*;
#[test]
fn destination_mutations_refuse_running_jobs_and_simultaneous_operations() {
    let state = Transfers::default();
    let lease = state.idle_destinations().unwrap();
    assert!(state.idle_destinations().is_err());
    drop(lease);
    state.running.store(true, Ordering::Release);
    assert!(state.idle_destinations().is_err());
    state.running.store(false, Ordering::Release);
    assert!(state.idle_destinations().is_ok());
}

#[test]
fn a_retired_start_does_not_consume_a_newer_preview() {
    let state = Transfers::default();
    let path = std::env::temp_dir().canonicalize().unwrap();
    *state.preview.lock().unwrap() = Some(Preview {
        id: "current".into(),
        target: Target::Mounted(Mounted::capture_folder(path).unwrap()),
        additional: Vec::new(),
        protection: None,
        items: Vec::new(),
        options: Value::Null,
        bytes: 0,
    });
    assert!(state.take_preview("retired").is_err());
    assert!(state.take_preview("current").is_ok());
    assert!(state.take_preview("current").is_err());
}

#[cfg(unix)]
#[test]
fn alias_paths_cannot_bypass_parallel_destination_overlap_checks() {
    let root = std::env::temp_dir().join(format!(
        "phemios-overlap-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(root.join("output/nested")).unwrap();
    std::os::unix::fs::symlink(&root, root.join("alias")).unwrap();
    for path in [root.join("output"), root.join("output/nested")] {
        let next = Target::Mounted(Mounted::capture_folder(path).unwrap());
        assert!(
            validate_destinations(&[
                Target::Mounted(Mounted::capture(root.join("alias/output")).unwrap()),
                next
            ])
            .is_err()
        );
    }
    std::fs::remove_dir_all(&root).unwrap();
}
