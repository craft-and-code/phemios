use super::*;
use std::os::unix::fs::symlink;

#[test]
fn overlapping_watched_folders_and_hard_links_count_once_and_links_are_not_followed() {
    let base = std::env::temp_dir().join(format!(
        "phemios-storage-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let root = base.join("watched");
    let nested = root.join("nested");
    fs::create_dir_all(&nested).unwrap();
    let song = root.join("song.flac");
    fs::write(&song, vec![1; 8192]).unwrap();
    fs::write(base.join("external"), vec![2; 65_536]).unwrap();
    fs::hard_link(&song, nested.join("same.flac")).unwrap();
    symlink(base.join("external"), nested.join("symbolic")).unwrap();
    let allocated = fs::metadata(&song).unwrap().blocks() * 512;
    assert!(allocated > 0);
    let roots = vec![nested, root];
    assert_eq!(measure(&song, roots.clone(), || true), Some(allocated));
    assert_eq!(measure(&song, roots.clone(), || false), None);
    assert_eq!(measure(&song, vec![base.join("offline")], || true), None);
    fs::remove_dir_all(base).unwrap();
}

#[test]
fn stopped_wait_keeps_its_slot_until_the_filesystem_worker_returns() {
    static WALK: AtomicBool = AtomicBool::new(false);
    let (started, ready) = mpsc::channel();
    let (release, wait) = mpsc::channel();
    let result = within_budget(&WALK, Duration::from_millis(200), move |_| {
        started.send(()).unwrap();
        let _ = wait.recv_timeout(Duration::from_secs(3));
        Some(17)
    });

    assert_eq!(result, None);
    ready.recv_timeout(Duration::from_secs(1)).unwrap();
    assert!(
        WALK.load(Ordering::Acquire),
        "timing out must leave the blocked worker in sole possession of the slot"
    );
    assert_eq!(
        within_budget(&WALK, Duration::from_secs(1), |_| Some(34)),
        None
    );
    release.send(()).unwrap();
}

#[test]
fn a_completed_worker_yields_its_measurement_and_releases_the_slot() {
    static WALK: AtomicBool = AtomicBool::new(false);
    assert_eq!(
        within_budget(&WALK, Duration::from_secs(1), |_| Some(17)),
        Some(17)
    );
    assert!(!WALK.load(Ordering::Acquire));
}
