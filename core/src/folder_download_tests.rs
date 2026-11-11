use super::*;
use serde_json::json;
struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let p = std::env::temp_dir().join(format!(
            "phemios-folder-download-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn chunk(offset: u64, bytes: &[u8], next: Option<u64>, size: u64) -> serde_json::Value {
    json!({"id":"file","name":"analysis.json","size":size,"offset":offset,"bytes":bytes,"nextOffset":next,"revision":"a".repeat(32)})
}
#[test]
fn streaming_original_files_preserves_existing_downloads_and_empty_files() {
    let f = Fixture::new();
    std::fs::write(f.0.join("analysis.json"), b"retained").unwrap();
    let (server, worker) = crate::network::test_support::replies(vec![
        ("/api/me/v1/folders/content", chunk(0, &[1, 2], Some(2), 4)),
        ("/api/me/v1/folders/content", chunk(2, &[3, 4], None, 4)),
    ]);
    let client = crate::network::test_support::client(server);
    let path = download(&client, &f.0, "file", || Ok(()), |publish| publish()).unwrap();
    worker.join().unwrap();
    assert_eq!(std::fs::read(path).unwrap(), [1, 2, 3, 4]);
    assert_eq!(
        std::fs::read(f.0.join("analysis.json")).unwrap(),
        b"retained"
    );
    let (server, worker) = crate::network::test_support::replies(vec![(
        "/api/me/v1/folders/content",
        chunk(0, &[], None, 0),
    )]);
    let path = download(
        &crate::network::test_support::client(server),
        &f.0,
        "file",
        || Ok(()),
        |publish| publish(),
    )
    .unwrap();
    worker.join().unwrap();
    assert_eq!(std::fs::metadata(path).unwrap().len(), 0);
}
#[test]
fn a_changed_revision_removes_the_partial_download_without_publishing_it() {
    let f = Fixture::new();
    let mut last = chunk(2, &[3, 4], None, 4);
    last["revision"] = json!("b".repeat(32));
    let (server, worker) = crate::network::test_support::replies(vec![
        ("/api/me/v1/folders/content", chunk(0, &[1, 2], Some(2), 4)),
        ("/api/me/v1/folders/content", last),
    ]);
    assert!(
        download(
            &crate::network::test_support::client(server),
            &f.0,
            "file",
            || Ok(()),
            |publish| publish(),
        )
        .is_err()
    );
    worker.join().unwrap();
    assert_eq!(std::fs::read_dir(&f.0).unwrap().count(), 0);
}

#[test]
fn retired_publication_authority_never_leaves_a_completed_or_partial_file() {
    let f = Fixture::new();
    let (server, worker) = crate::network::test_support::replies(vec![(
        "/api/me/v1/folders/content",
        chunk(0, &[42], None, 1),
    )]);
    let reached = std::cell::Cell::new(false);
    let result = download(
        &crate::network::test_support::client(server),
        &f.0,
        "file",
        || Ok(()),
        |_| {
            reached.set(true);
            Err("Session retired".into())
        },
    );
    worker.join().unwrap();
    assert!(reached.get());
    assert!(result.is_err());
    assert_eq!(std::fs::read_dir(&f.0).unwrap().count(), 0);
}

#[test]
fn pinned_companion_streams_refuse_changed_sizes_revisions_and_existing_files() {
    let f = Fixture::new();
    let output = f.0.join("rip.log");
    let (server, worker) = crate::network::test_support::replies(vec![
        ("/api/me/v1/folders/content", chunk(0, &[1, 2], Some(2), 4)),
        ("/api/me/v1/folders/content", chunk(2, &[3, 4], None, 4)),
    ]);
    download_exact(
        &crate::network::test_support::client(server),
        "file",
        &"a".repeat(32),
        4,
        &output,
        &|| Ok(()),
    )
    .unwrap();
    worker.join().unwrap();
    assert_eq!(std::fs::read(&output).unwrap(), [1, 2, 3, 4]);
    for (size, revision) in [(5, "a"), (4, "b"), (4, "a")] {
        let (server, worker) = crate::network::test_support::replies(vec![(
            "/api/me/v1/folders/content",
            chunk(0, &[1, 2, 3, 4], None, 4),
        )]);
        assert!(
            download_exact(
                &crate::network::test_support::client(server),
                "file",
                &revision.repeat(32),
                size,
                &output,
                &|| Ok(())
            )
            .is_err()
        );
        worker.join().unwrap();
        assert_eq!(std::fs::read(&output).unwrap(), [1, 2, 3, 4]);
    }
    std::fs::remove_file(&output).unwrap();
    let mut changed = chunk(2, &[3, 4], None, 4);
    changed["revision"] = json!("b".repeat(32));
    let (server, worker) = crate::network::test_support::replies(vec![
        ("/api/me/v1/folders/content", chunk(0, &[1, 2], Some(2), 4)),
        ("/api/me/v1/folders/content", changed),
    ]);
    assert!(
        download_exact(
            &crate::network::test_support::client(server),
            "file",
            &"a".repeat(32),
            4,
            &output,
            &|| Ok(())
        )
        .is_err()
    );
    worker.join().unwrap();
    assert!(!output.exists());
}
