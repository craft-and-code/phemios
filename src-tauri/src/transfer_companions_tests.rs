use super::*;
use crate::transfer::Owner;
use serde_json::json;
use std::sync::{Arc, Mutex, atomic::AtomicU64};
fn item() -> Item {
    let (client, _) = crate::account_test_support::sessions();
    Item {
        owner: Owner {
            client: client.clone(),
            session: Arc::new(Mutex::new(Some(client))),
            generation: Arc::new(AtomicU64::new(1)),
            ticket: "1".into(),
        },
        reference: "track:first".into(),
        stamp: "stamp".into(),
        relative: PathBuf::from("Artist/Album/01.flac"),
        bytes: 1,
        companions: Vec::new(),
    }
}
#[test]
fn companion_plans_deduplicate_batched_files_and_refuse_escape_or_unknown_anchors() {
    let row = json!({"anchor":"track:first","id":"opaque-file","revision":"a".repeat(32),"bytes":3,"components":["Artist","Album","rip.log"],"key":["artist","album","rip.log"]});
    let mut items = [item()];
    let mut seen = BTreeSet::new();
    let mut paths = BTreeSet::new();
    let mut bytes = 1;
    for _ in 0..2 {
        attach(
            &json!({"extras":[row.clone()]}),
            &mut items,
            "local",
            None,
            &mut seen,
            &mut paths,
            &mut bytes,
        )
        .unwrap();
    }
    assert_eq!(items[0].companions.len(), 1);
    assert_eq!(bytes, 4);
    for (field, value) in [
        ("anchor", json!("track:other")),
        ("revision", json!("invalid")),
        ("components", json!(["..", "escape"])),
        ("components", json!(["Other", "Album", "rip.log"])),
    ] {
        let mut wrong = row.clone();
        wrong[field] = value;
        assert!(
            attach(
                &json!({"extras":[wrong]}),
                &mut [item()],
                "local",
                None,
                &mut BTreeSet::new(),
                &mut BTreeSet::new(),
                &mut 1
            )
            .is_err()
        );
    }
}

#[test]
fn older_engine_playlist_companions_are_not_staged() {
    let playlist = json!({"anchor":"track:first","id":"playlist","revision":"a".repeat(32),"bytes":80,"components":["Artist","Album","Album.M3U8"],"key":["artist","album","album.m3u8"]});
    let report = json!({"anchor":"track:first","id":"log","revision":"a".repeat(32),"bytes":4,"components":["Artist","Album","rip.log"],"key":["artist","album","rip.log"]});
    let mut items = [item()];
    let mut paths = BTreeSet::new();
    let mut bytes = 1;
    attach(
        &json!({"extras":[playlist,report]}),
        &mut items,
        "local",
        None,
        &mut BTreeSet::new(),
        &mut paths,
        &mut bytes,
    )
    .unwrap();
    assert_eq!(items[0].companions.len(), 1);
    assert_eq!(items[0].companions[0].id, "log");
    assert_eq!(bytes, 5);
    assert_eq!(paths.len(), 1);
}
