use super::*;
#[test]
fn closing_status_never_waits_on_a_decoder_waiting_for_the_ui_loop() {
    let dvd = Dvd::default();
    *dvd.1.lock().unwrap() = Some("one".into());
    let guard = dvd.0.lock().unwrap();
    let query = dvd.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    let worker = std::thread::spawn(move || tx.send(query.token()).unwrap());
    let result = rx.recv_timeout(std::time::Duration::from_secs(1));
    drop(guard);
    worker.join().unwrap();
    assert_eq!(result.unwrap(), Some("one".into()));
}
#[test]
fn cancelled_opening_clears_its_marker_without_retiring_a_successor() {
    let dvd = Dvd::default();
    *dvd.1.lock().unwrap() = Some("one".into());
    {
        let _opening = Opening {
            dvd: &dvd,
            token: "one",
            published: false,
        };
    }
    assert!(!dvd.reading());
    *dvd.1.lock().unwrap() = Some("two".into());
    clear_token(&dvd, "one").unwrap();
    assert_eq!(dvd.token().as_deref(), Some("two"));
}

#[test]
fn stale_account_selection_cannot_replace_a_newer_native_grant() {
    let dvd = Dvd::default();
    let generation = Arc::new(AtomicU64::new(1));
    let stamps =
        crate::cd_accounts::capture([(Arc::new(Mutex::new(None)), generation.clone())]).unwrap();
    let path = std::env::temp_dir().join(format!(
        "phemios-dvd-grant-{}-{:?}.iso",
        std::process::id(),
        std::thread::current().id()
    ));
    let _file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .unwrap();
    let source = || Source::open(&path, SourceKind::Iso).unwrap();
    publish_selection(&dvd, &stamps, "new".into(), "owner".into(), source()).unwrap();
    generation.store(2, Ordering::SeqCst);
    assert!(publish_selection(&dvd, &stamps, "old".into(), "owner".into(), source()).is_err());
    assert_eq!(dvd.0.lock().unwrap().pending.as_ref().unwrap().0, "new");
    drop(_file);
    std::fs::remove_file(path).unwrap();
}
