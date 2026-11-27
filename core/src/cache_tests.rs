use super::*;
use serde_json::json;
fn fixture() -> Cache {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    Cache::new(std::env::temp_dir().join(format!(
        "phemios-cache-test-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    )))
}
#[test]
fn snapshots_round_trip_without_credentials_and_corruption_is_preserved() {
    let cache = fixture();
    assert!(cache.load().unwrap().is_none());
    let snapshot = cache
        .save(
            json!({"artists":[],"albums":[],"server":"http://localhost:1","accountId":"fictional"}),
        )
        .unwrap();
    assert_eq!(cache.load().unwrap(), Some(snapshot));
    fs::write(cache.root.join("catalog.json"), b"corrupt").unwrap();
    assert!(cache.load().is_err());
    assert_eq!(
        fs::read(cache.root.join("catalog.json")).unwrap(),
        b"corrupt"
    );
    fs::remove_dir_all(cache.root).unwrap();
}
#[test]
fn image_cache_is_shared_by_accounts_but_partitioned_by_authority_catalog_and_kind() {
    let cache = fixture();
    let snapshot = cache
        .save(
            json!({"artists":[],"albums":[],"server":"http://localhost:1","accountId":"fictional"}),
        )
        .unwrap();
    cache
        .save_image(&snapshot, "release:one", "cover", b"picture")
        .unwrap();
    assert_eq!(
        cache.image(&snapshot, "release:one", "cover").unwrap(),
        Some(b"picture".to_vec())
    );
    let mut other = snapshot.clone();
    other["accountId"] = json!("other");
    assert_eq!(
        cache.image(&other, "release:one", "cover").unwrap(),
        Some(b"picture".to_vec())
    );
    other["server"] = json!("https://different.invalid");
    assert!(
        cache
            .image(&other, "release:one", "cover")
            .unwrap()
            .is_none()
    );
    other = snapshot.clone();
    other["scannedAt"] = json!("next");
    assert!(
        cache
            .image(&other, "release:one", "cover")
            .unwrap()
            .is_none()
    );
    assert!(
        cache
            .image(&snapshot, "release:one", "banner")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}
#[test]
fn unchanged_catalog_reuses_art_after_another_sync() {
    let cache = fixture();
    let snapshot = json!({"artists":[],"albums":[],"server":"http://localhost:1","accountId":"fictional","scannedAt":7,"cachedAt":"first"});
    cache
        .save_image(&snapshot, "release:one", "cover", b"picture")
        .unwrap();
    let mut refreshed = snapshot.clone();
    refreshed["cachedAt"] = json!("second");
    assert_eq!(
        cache.image(&refreshed, "release:one", "cover").unwrap(),
        Some(b"picture".to_vec())
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn optional_public_track_and_label_arrays_refuse_corruption_without_replacing_cache() {
    let cache = fixture();
    let base =
        json!({"artists":[],"albums":[],"server":"http://localhost:1","accountId":"fictional"});
    let saved = cache.save(base.clone()).unwrap();
    for key in ["tracks", "labels"] {
        for invalid in [Value::Null, json!({})] {
            let mut next = base.clone();
            next[key] = invalid;
            assert!(cache.save(next).is_err());
            assert_eq!(cache.load().unwrap(), Some(saved.clone()));
        }
    }
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn a_deferred_track_snapshot_cannot_replace_the_cache_with_a_conflicting_track_list() {
    let cache = fixture();
    let saved = cache
        .save(json!({
            "artists": [], "albums": [], "tracksOnDemand": true,
            "server": "http://localhost:1", "accountId": "fictional"
        }))
        .unwrap();
    let mut conflicting = saved.clone();
    conflicting["tracks"] = json!([]);
    assert!(cache.save(conflicting).is_err());
    assert_eq!(cache.load().unwrap(), Some(saved));
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn a_supervised_projection_cannot_replace_the_shared_public_cache() {
    let cache = fixture();
    let public = cache
        .save(
            json!({"artists":[],"albums":[],"server":"https://music.example","accountId":"adult"}),
        )
        .unwrap();
    let mut restricted = public.clone();
    restricted["accountId"] = json!("child");
    restricted["parentalEnabled"] = json!(true);
    assert!(cache.save(restricted).is_err());
    assert_eq!(cache.load().unwrap(), Some(public));
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn public_publication_strips_disabled_parental_rules_from_bytes_and_returned_values() {
    let cache = fixture();
    let snapshot = cache.save(json!({"artists":[],"albums":[],"server":"https://music.example","accountId":"adult","parentalEnabled":false,"parentalRevision":4,"parentalPolicy":{"enabled":false,"blocked_artists":["artist:private-hidden"],"blocked_podcasts":["https://private.example/rss"]}})).unwrap();
    assert!(snapshot.get("parentalPolicy").is_none());
    assert_eq!(cache.load().unwrap(), Some(snapshot));
    let bytes = fs::read_to_string(cache.root.join("catalog.json")).unwrap();
    assert!(!bytes.contains("private-hidden"));
    assert!(!bytes.contains("private.example"));
    assert!(!bytes.contains("parentalPolicy"));
    assert!(!bytes.contains("parentalEnabled"));
    assert!(!bytes.contains("parentalRevision"));
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn old_supervised_disk_projections_are_refused_without_rewriting_the_cache() {
    let cache = fixture();
    fs::create_dir_all(&cache.root).unwrap();
    let bytes = json!({"artists":[],"albums":[],"server":"https://music.example","accountId":"child","parentalEnabled":true,"parentalPolicy":{"enabled":true}}).to_string();
    fs::write(cache.root.join("catalog.json"), &bytes).unwrap();
    assert!(cache.load().is_err());
    assert_eq!(
        fs::read_to_string(cache.root.join("catalog.json")).unwrap(),
        bytes
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn old_public_cache_loses_parental_rules_in_memory_and_on_disk_without_changing_its_stamp() {
    let cache = fixture();
    fs::create_dir_all(&cache.root).unwrap();
    fs::write(cache.root.join("catalog.json"), json!({"artists":[],"albums":[],"server":"https://music.example","accountId":"adult","cachedAt":"original-stamp","parentalEnabled":false,"parentalRevision":4,"parentalPolicy":{"enabled":false,"blocked_artists":["artist:private-hidden"],"blocked_podcasts":["https://private.example/rss"]}}).to_string()).unwrap();
    let snapshot = cache.load().unwrap().unwrap();
    assert_eq!(snapshot["cachedAt"], "original-stamp");
    assert!(snapshot.get("parentalRevision").is_none());
    assert!(snapshot.get("parentalEnabled").is_none());
    assert!(snapshot.get("parentalPolicy").is_none());
    let bytes = fs::read_to_string(cache.root.join("catalog.json")).unwrap();
    assert!(!bytes.contains("parentalPolicy"));
    assert!(!bytes.contains("private-hidden"));
    assert!(!bytes.contains("private.example"));
    assert!(bytes.contains("original-stamp"));
    assert_eq!(cache.load().unwrap(), Some(snapshot));
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn catalog_migration_and_new_publication_share_one_clone_transaction() {
    use std::sync::mpsc;
    use std::time::Duration;
    let cache = fixture();
    fs::create_dir_all(&cache.root).unwrap();
    fs::write(cache.root.join("catalog.json"), json!({"artists":[],"albums":[],"server":"https://music.example","accountId":"adult","cachedAt":"old","parentalEnabled":false,"parentalPolicy":{"blocked_artists":["artist:private-hidden"]}}).to_string()).unwrap();
    let transaction = cache.catalog_io.lock().unwrap();
    let reader = cache.clone();
    let (reading, reading_started) = mpsc::channel();
    let (read_done, loaded) = mpsc::channel();
    let reader_thread = std::thread::spawn(move || {
        reading.send(()).unwrap();
        read_done.send(reader.load()).unwrap();
    });
    reading_started
        .recv_timeout(Duration::from_secs(3))
        .unwrap();
    assert!(matches!(
        loaded.recv_timeout(Duration::from_millis(40)),
        Err(mpsc::RecvTimeoutError::Timeout)
    ));
    let writer = cache.clone();
    let (writing, writing_started) = mpsc::channel();
    let (write_done, saved) = mpsc::channel();
    let writer_thread = std::thread::spawn(move || {
        writing.send(()).unwrap();
        write_done.send(writer.save(json!({"artists":[],"albums":[{"reference":"release:new"}],"server":"https://music.example","accountId":"adult"}))).unwrap();
    });
    writing_started
        .recv_timeout(Duration::from_secs(3))
        .unwrap();
    assert!(matches!(
        saved.recv_timeout(Duration::from_millis(40)),
        Err(mpsc::RecvTimeoutError::Timeout)
    ));
    // Neither the old read/migration nor the newer publication may cross another catalog transaction.
    drop(transaction);
    let migrated = loaded
        .recv_timeout(Duration::from_secs(3))
        .unwrap()
        .unwrap()
        .unwrap();
    let newest = saved.recv_timeout(Duration::from_secs(3)).unwrap().unwrap();
    reader_thread.join().unwrap();
    writer_thread.join().unwrap();
    assert!(migrated.get("parentalPolicy").is_none());
    assert_eq!(cache.load().unwrap(), Some(newest));
    assert!(
        fs::read_to_string(cache.root.join("catalog.json"))
            .unwrap()
            .contains("release:new")
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn legacy_artwork_is_promoted_to_the_shared_cache_without_another_account_read() {
    let cache = fixture();
    let snapshot = json!({"artists":[],"albums":[],"server":"https://example.invalid","accountId":"first","scannedAt":7});
    let old = cache.image_path(&snapshot, "release:one", "cover", ImageKey::Account);
    write_atomic(&old, b"retained-picture").unwrap();
    assert_eq!(
        cache.image(&snapshot, "release:one", "cover").unwrap(),
        Some(b"retained-picture".to_vec())
    );
    fs::remove_file(old).unwrap();
    let mut next = snapshot.clone();
    next["accountId"] = json!("second");
    assert_eq!(
        cache.image(&next, "release:one", "cover").unwrap(),
        Some(b"retained-picture".to_vec())
    );
    next["server"] = json!("https://different.invalid");
    assert!(
        cache
            .image(&next, "release:one", "cover")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn explicit_removal_deletes_only_public_catalogue_and_artwork_and_retires_old_reads() {
    let cache = fixture();
    let snapshot = cache.save(json!({"artists":[], "albums":[], "server":"https://fixture.example", "accountId":"fixture"})).unwrap();
    cache
        .save_image(&snapshot, "release:fixture", "cover", b"art")
        .unwrap();
    fs::write(cache.root.join("unrelated-personal-document"), b"keep").unwrap();
    let revision = cache.revision();
    cache.clear().unwrap();
    assert_ne!(cache.revision(), revision);
    assert_eq!(cache.clone().revision(), cache.revision());
    assert!(cache.load().unwrap().is_none());
    assert!(!cache.root.join("artwork").exists());
    assert_eq!(
        fs::read(cache.root.join("unrelated-personal-document")).unwrap(),
        b"keep"
    );
    cache.clear().unwrap();
    fs::remove_dir_all(cache.root).unwrap();
}

#[cfg(unix)]
#[test]
fn cache_removal_refuses_redirected_artwork_without_touching_its_target() {
    let cache = fixture();
    fs::create_dir_all(&cache.root).unwrap();
    let target = cache.root.join("retained");
    fs::create_dir(&target).unwrap();
    fs::write(target.join("keep"), b"keep").unwrap();
    std::os::unix::fs::symlink(&target, cache.root.join("artwork")).unwrap();
    assert!(cache.clear_images().is_err());
    assert!(cache.clear().is_err());
    assert_eq!(fs::read(target.join("keep")).unwrap(), b"keep");
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn label_logo_bytes_and_presence_survive_an_offline_cache_reopen() {
    let cache = fixture();
    let snapshot = cache.save(json!({"server":"https://fictional.example","accountId":"fictional","scannedAt":7,"artists":[],"albums":[],"labels":[{"reference":"label:studio","name":"Studio","releases":[],"release_count":0,"logo":true}]})).unwrap();
    cache
        .save_image(&snapshot, "label:studio", "logo", b"fixture PNG")
        .unwrap();
    let reopened = Cache::new(cache.root.clone());
    let saved = reopened.load().unwrap().unwrap();
    assert_eq!(saved["labels"][0]["logo"], true);
    assert_eq!(
        reopened.image(&saved, "label:studio", "logo").unwrap(),
        Some(b"fixture PNG".to_vec())
    );
    assert!(
        reopened
            .image(&saved, "artist:studio", "logo")
            .unwrap()
            .is_none()
    );
    assert!(
        reopened
            .image(&saved, "label:studio", "cover")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn booklet_cache_preserves_pdf_bytes_isolates_owners_and_retires_clears() {
    let cache = fixture();
    let bytes = b"%PDF-1.7\nexample\n%%EOF";
    let owner = json!({"server":"http://localhost:1","account":{"id":"reader"}});
    let first = cache
        .publish_booklet(
            &owner,
            "release:fictional",
            "1234567890abcdef",
            bytes,
            cache.revision(),
        )
        .unwrap();
    assert_eq!(fs::read(&first).unwrap(), bytes);
    assert_eq!(
        cache
            .publish_booklet(
                &owner,
                "release:fictional",
                "1234567890abcdef",
                bytes,
                cache.revision()
            )
            .unwrap(),
        first
    );
    let other = cache
        .publish_booklet(
            &json!({"server":"http://localhost:1","account":{"id":"another"}}),
            "release:fictional",
            "1234567890abcdef",
            bytes,
            cache.revision(),
        )
        .unwrap();
    assert_ne!(first, other);
    assert!(
        cache
            .publish_booklet(&owner, "track:fictional", "1234567890abcdef", bytes, 0)
            .is_err()
    );
    assert!(
        cache
            .publish_booklet(&owner, "release:fictional", "../private.pdf", bytes, 0)
            .is_err()
    );
    assert!(
        cache
            .publish_booklet(
                &owner,
                "release:fictional",
                "1234567890abcdef",
                b"not PDF",
                0
            )
            .is_err()
    );
    let revision = cache.revision();
    cache.clear().unwrap();
    assert!(!first.exists());
    assert!(!other.exists());
    assert!(
        cache
            .publish_booklet(
                &owner,
                "release:fictional",
                "1234567890abcdef",
                bytes,
                revision
            )
            .is_err()
    );
}

#[test]
fn image_quota_counts_both_sources_and_evicts_the_oldest_after_restart() {
    let server = fixture();
    let local = server.local();
    let snapshot = json!({"server":"https://example.invalid","accountId":"test","scannedAt":7});
    let image = vec![7; 600_000];
    server
        .save_image(&snapshot, "release:recent", "cover", &image)
        .unwrap();
    local
        .save_image(&snapshot, "release:old", "cover", &image)
        .unwrap();
    let old = local.image_path(&snapshot, "release:old", "cover", ImageKey::Shared);
    let old_time = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(100);
    fs::OpenOptions::new()
        .write(true)
        .open(old)
        .unwrap()
        .set_modified(old_time)
        .unwrap();
    assert_eq!(server.image_usage().unwrap().used_bytes, 1_200_000);

    let reopened = Cache::new(server.root.clone());
    assert_eq!(
        reopened
            .local()
            .image(&snapshot, "release:old", "cover")
            .unwrap(),
        Some(image.clone())
    );
    let reopened = Cache::new(server.root.clone());
    let kept = reopened.set_image_limit(1).unwrap();
    assert_eq!((kept.used_bytes, kept.limit_mib), (600_000, 1));
    assert!(
        reopened
            .image(&snapshot, "release:recent", "cover")
            .unwrap()
            .is_none()
    );
    assert_eq!(
        reopened
            .local()
            .image(&snapshot, "release:old", "cover")
            .unwrap(),
        Some(image.clone())
    );
    assert_eq!(server.image_usage().unwrap().limit_mib, 1);
    local
        .save_image(&snapshot, "release:next", "cover", &image)
        .unwrap();
    assert!(
        reopened
            .local()
            .image(&snapshot, "release:old", "cover")
            .unwrap()
            .is_none()
    );
    assert_eq!(reopened.image_usage().unwrap().used_bytes, 600_000);
    assert!(reopened.set_image_limit(65_537).is_err());
    assert_eq!(reopened.image_usage().unwrap().limit_mib, 1);
    fs::remove_dir_all(server.root).unwrap();
}

#[test]
fn clear_images_keeps_catalogues_booklets_and_the_quota_and_retires_active_downloads() {
    let server = fixture();
    let local = server.local();
    let snapshot = json!({"artists":[], "albums":[], "server":"https://example.invalid","accountId":"test","scannedAt":7});
    let saved = server.save(snapshot.clone()).unwrap();
    let local_saved = local.save(snapshot.clone()).unwrap();
    server.set_image_limit(2).unwrap();
    server
        .save_image(&snapshot, "release:cover", "cover", b"art")
        .unwrap();
    local
        .save_image(&snapshot, "artist:portrait", "portrait", b"picture")
        .unwrap();
    let unrelated = server.root.join("artwork/keep.txt");
    fs::write(&unrelated, b"keep").unwrap();
    let booklet = server
        .publish_booklet(
            &snapshot,
            "release:cover",
            "1234567890abcdef",
            b"%PDF-fixture",
            server.revision(),
        )
        .unwrap();
    let other_instance = Cache::new(server.root.clone()).local();
    let revision = other_instance.image_revision().unwrap();

    let cleared = local.clear_images().unwrap();
    assert_eq!((cleared.used_bytes, cleared.limit_mib), (0, 2));
    other_instance
        .save_image_at(&snapshot, "artist:portrait", "portrait", b"late", revision)
        .unwrap();
    assert!(
        local
            .image(&snapshot, "artist:portrait", "portrait")
            .unwrap()
            .is_none()
    );
    assert_eq!(server.load().unwrap(), Some(saved));
    assert_eq!(local.load().unwrap(), Some(local_saved));
    assert_eq!(fs::read(booklet).unwrap(), b"%PDF-fixture");
    assert_eq!(fs::read(unrelated).unwrap(), b"keep");

    server.set_image_limit(0).unwrap();
    local
        .save_image(&snapshot, "artist:portrait", "portrait", b"fresh")
        .unwrap();
    let reopened = Cache::new(server.root.clone());
    assert_eq!(reopened.image_usage().unwrap().limit_mib, 0);
    assert_eq!(reopened.image_usage().unwrap().used_bytes, 0);
    fs::remove_dir_all(server.root).unwrap();
}

#[test]
fn a_sqlite_publication_in_the_same_second_does_not_reuse_stale_artwork() {
    let cache = fixture();
    let mut snapshot = json!({"server":"https://example.invalid","accountId":"test","scannedAt":7,"catalogueOnDemand":{"revision":"11"}});
    cache
        .save_image(&snapshot, "release:album", "cover", b"before")
        .unwrap();
    assert!(
        cache
            .image(&snapshot, "release:album", "cover")
            .unwrap()
            .is_some()
    );
    snapshot["catalogueOnDemand"]["revision"] = json!("12");
    assert!(
        cache
            .image(&snapshot, "release:album", "cover")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn managed_local_images_survive_a_new_loopback_port_at_the_same_catalogue_revision() {
    let cache = fixture();
    let local = cache.local();
    let snapshot = local.save(json!({
        "server": "https://127.0.0.1:40001", "accountId": "fictional", "scannedAt": 7,
        "artists": [], "albums": [], "tracksOnDemand": true,
        "catalogueOnDemand": { "revision": "1", "artists": 1, "albums": 1, "labels": 0, "tracks": 1 }
    })).unwrap();
    let artwork = [
        ("artist:one", "portrait", b"portrait".as_slice()),
        ("artist:one", "background", b"background".as_slice()),
        ("release:one", "cover", b"cover".as_slice()),
    ];
    for (reference, kind, bytes) in artwork {
        let old = local.image_path(&snapshot, reference, kind, ImageKey::Shared);
        write_atomic(&old, bytes).unwrap();
        assert_eq!(
            local.image(&snapshot, reference, kind).unwrap().as_deref(),
            Some(bytes)
        );
        fs::remove_file(old).unwrap();
        cache.save_image(&snapshot, reference, kind, bytes).unwrap();
    }
    let reopened = Cache::new(cache.root.clone());
    let local = reopened.local();
    let mut held = local.load().unwrap().unwrap();
    held["server"] = json!("https://127.0.0.1:40002");
    let held = local.save(held).unwrap();

    for (reference, kind, bytes) in artwork {
        assert_eq!(
            local.image(&held, reference, kind).unwrap().as_deref(),
            Some(bytes)
        );
        assert!(reopened.image(&held, reference, kind).unwrap().is_none());
    }
    let mut next = held;
    next["catalogueOnDemand"]["revision"] = json!("2");
    assert!(
        local
            .image(&next, "release:one", "cover")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn artist_image_refresh_is_targeted_and_preserves_originals_and_other_sources() {
    let cache = fixture();
    let snapshot = cache.save(json!({"server":"https://library.invalid", "accountId":"one", "scannedAt":1, "artists":[], "albums":[]})).unwrap();
    let local = cache.local();
    let mut other = snapshot.clone();
    other["server"] = json!("https://other.invalid");
    for kind in ["portrait", "banner", "background", "logo"] {
        cache
            .save_image(&snapshot, "artist:one", kind, b"target")
            .unwrap();
        write_atomic(
            &cache.image_path(&snapshot, "artist:one", kind, ImageKey::Account),
            b"legacy",
        )
        .unwrap();
    }
    cache
        .save_image(&snapshot, "artist:two", "portrait", b"other artist")
        .unwrap();
    cache
        .save_image(&snapshot, "release:one", "cover", b"album")
        .unwrap();
    cache
        .save_image(&other, "artist:one", "portrait", b"other server")
        .unwrap();
    local
        .save_image(&snapshot, "artist:one", "portrait", b"local")
        .unwrap();
    fs::write(cache.root.join("original.jpg"), b"original").unwrap();
    let catalog = fs::read(cache.root.join("catalog.json")).unwrap();
    let revision = cache.image_revision().unwrap();
    let usage = cache.clear_artist_images(&snapshot, "artist:one").unwrap();
    assert!(usage.used_bytes > 0);
    for kind in ["portrait", "banner", "background", "logo"] {
        assert!(
            cache
                .image(&snapshot, "artist:one", kind)
                .unwrap()
                .is_none()
        );
    }
    assert_eq!(
        cache.image(&snapshot, "artist:two", "portrait").unwrap(),
        Some(b"other artist".to_vec())
    );
    assert_eq!(
        cache.image(&snapshot, "release:one", "cover").unwrap(),
        Some(b"album".to_vec())
    );
    assert_eq!(
        cache.image(&other, "artist:one", "portrait").unwrap(),
        Some(b"other server".to_vec())
    );
    assert_eq!(
        local.image(&snapshot, "artist:one", "portrait").unwrap(),
        Some(b"local".to_vec())
    );
    assert_eq!(
        fs::read(cache.root.join("original.jpg")).unwrap(),
        b"original"
    );
    assert_eq!(fs::read(cache.root.join("catalog.json")).unwrap(), catalog);
    cache
        .save_image_at(
            &snapshot,
            "artist:one",
            "portrait",
            b"stale download",
            revision,
        )
        .unwrap();
    assert!(
        cache
            .image(&snapshot, "artist:one", "portrait")
            .unwrap()
            .is_none()
    );
    fs::remove_dir_all(cache.root).unwrap();
}

#[test]
fn artist_image_refresh_rejects_non_artist_references_without_clearing_images() {
    let cache = fixture();
    let snapshot = json!({"server":"https://library.invalid", "accountId":"one", "scannedAt":1});
    cache
        .save_image(&snapshot, "artist:one", "portrait", b"keep")
        .unwrap();
    for reference in [
        "",
        "artist:",
        "release:one",
        &format!("artist:{}", "a".repeat(4096)),
    ] {
        assert!(cache.clear_artist_images(&snapshot, reference).is_err());
    }
    assert_eq!(
        cache.image(&snapshot, "artist:one", "portrait").unwrap(),
        Some(b"keep".to_vec())
    );
    fs::remove_dir_all(cache.root).unwrap();
}
