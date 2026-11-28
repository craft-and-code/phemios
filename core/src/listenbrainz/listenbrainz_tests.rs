use super::*;
use crate::network::test_support::local_administrator;
#[path = "listenbrainz_test_support.rs"]
mod support;
use support::*;
#[test]
fn accepted_listens_survive_restart_retry_and_are_not_uploaded_twice() {
    let root = folder();
    let (server, engine) = replies(vec![
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(150000)),
        ("/api/v1/track", detail()),
        ("/api/auth/v1/session", live()),
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(150000)),
        ("/api/auth/v1/session", live()),
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(150000)),
    ]);
    let client = local_administrator(server);
    let (origin, remote) = provider(vec![503, 200], false);
    let mut store = seeded(root.clone(), &client);
    store.provider.origin = origin.clone();
    let status = run(&mut store, &client, Change::Sync, NOW + 2);
    assert_eq!(status["pending"], 1);
    assert_eq!(status["sent"], 0);
    assert!(status["error"].is_string());
    let mut reopened = secure_store(root.clone());
    reopened.provider.origin = origin;
    let status = run(&mut reopened, &client, Change::Sync, NOW + 33);
    assert_eq!(status["pending"], 0);
    assert_eq!(status["sent"], 1);
    let status = run(&mut reopened, &client, Change::Sync, NOW + 34);
    assert_eq!(status["sent"], 1);
    engine.join().unwrap();
    remote.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn tokens_are_private_disabled_until_opt_in_and_existing_visits_are_not_backfilled() {
    let root = folder();
    let (server, engine) = replies(vec![
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(100000)),
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(150000)),
    ]);
    let client = local_administrator(server);
    let (origin, remote) = provider(vec![200], true);
    let mut store = secure_store(root.clone());
    store.provider.origin = origin;
    assert_eq!(
        run(&mut store, &client, Change::Read, NOW)["configured"],
        false
    );
    let status = run(
        &mut store,
        &client,
        Change::SaveToken {
            token: TOKEN.into(),
        },
        NOW,
    );
    assert_eq!(status["enabled"], false);
    assert!(!status.to_string().contains(TOKEN));
    assert_eq!(
        run(
            &mut store,
            &client,
            Change::SetEnabled { enabled: true },
            NOW + 2
        )["enabled"],
        true
    );
    assert_eq!(run(&mut store, &client, Change::Sync, NOW + 3)["sent"], 0);
    let other = crate::private_store_test_support::clients(&[("other-listener", "user")]).remove(0);
    assert_eq!(
        run(&mut store, &other, Change::Read, NOW + 4)["configured"],
        false
    );
    assert_eq!(
        run(&mut store, &client, Change::Remove, NOW + 4)["configured"],
        false
    );
    engine.join().unwrap();
    remote.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn duration_threshold_uses_heard_time_and_never_a_seek_position() {
    let (server, engine) = replies(vec![
        ("/api/v1/track", detail()),
        ("/api/v1/track", detail()),
        ("/api/v1/track", json!({"duration_ms":null})),
        ("/api/v1/track", json!({"duration_ms":null})),
    ]);
    let client = local_administrator(server);
    let mut doc = Document {
        since: NOW,
        ..Default::default()
    };
    // A visit starting during the activation second is conservatively excluded,
    // even when it had not yet appeared in the activation history snapshot.
    let mut simultaneous = history(300000);
    simultaneous["items"][0]["at"] = NOW.into();
    collect::collect(&mut doc, &simultaneous, &client, NOW + 2, &|| Ok(())).unwrap();
    assert!(doc.pending.is_empty());
    let mut before = history(149999);
    before["items"][0]["position_ms"] = 300000.into();
    collect::collect(&mut doc, &before, &client, NOW + 2, &|| Ok(())).unwrap();
    assert!(doc.pending.is_empty());
    collect::collect(&mut doc, &history(150000), &client, NOW + 2, &|| Ok(())).unwrap();
    assert_eq!(doc.pending.len(), 1);
    doc.pending.clear();
    collect::collect(&mut doc, &history(239999), &client, NOW + 2, &|| Ok(())).unwrap();
    assert!(doc.pending.is_empty());
    collect::collect(&mut doc, &history(240000), &client, NOW + 2, &|| Ok(())).unwrap();
    assert_eq!(doc.pending.len(), 1);
    engine.join().unwrap();
}
#[test]
fn malformed_storage_and_retired_sessions_cannot_publish_or_erase_credentials() {
    let root = folder();
    let client = crate::private_store_test_support::clients(&[("listener", "user")]).remove(0);
    let mut store = seeded(root.clone(), &client);
    assert!(
        store
            .execute(
                Source::Local,
                &client,
                Change::Remove,
                NOW,
                || Err("retired".into()),
                |_, _| panic!("retired write")
            )
            .is_err()
    );
    assert_eq!(
        run(&mut store, &client, Change::Read, NOW)["configured"],
        true
    );
    let owner = private_documents::owner(Source::Local, &client).unwrap();
    let path = store.document.path(&owner);
    let before = b"unreadable private document";
    std::fs::write(&path, before).unwrap();
    assert!(
        store
            .execute(
                Source::Local,
                &client,
                Change::Remove,
                NOW,
                || Ok(()),
                |store, doc| store.publish(Source::Local, &client, doc)
            )
            .is_err()
    );
    assert_eq!(std::fs::read(path).unwrap(), before);
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn newly_hidden_content_suspends_delivery_without_discarding_its_outbox() {
    let root = folder();
    let (server, engine) = replies(vec![(
        "/api/me/v1/parental",
        json!({"owner":"listener","revision":2,"policy":{"enabled":true,"blocked_artists":[],"blocked_albums":["release:hidden"]},"allowed":true}),
    )]);
    let client = crate::network::test_support::named_account(server, "listener", "user", true);
    let mut store = seeded(root.clone(), &client);
    let mut document = store.load(Source::Local, &client).unwrap();
    document.pending.push(model::Submission {key:"a".repeat(64),payload:json!({"listened_at":NOW+1,"track_metadata":{"artist_name":"Example musician","track_name":"A fictional song","additional_info":{"submission_client":"Phémios","submission_client_version":"test"}}})});
    store.publish(Source::Local, &client, &document).unwrap();
    let status = run(&mut store, &client, Change::Sync, NOW + 2);
    assert!(status["error"].as_str().unwrap().contains("suspendu"));
    assert_eq!(status["sent"], 0);
    assert_eq!(status["pending"], 1);
    assert_eq!(status["configured"], true);
    engine.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn a_changed_live_role_cannot_use_a_retained_administrator_exemption() {
    let root = folder();
    let (server, engine) = replies(vec![(
        "/api/auth/v1/session",
        json!({"id":"local","role":"auditor","enabled":true,"parental_enabled":false}),
    )]);
    let client = local_administrator(server);
    let mut store = seeded(root.clone(), &client);
    assert!(
        store
            .execute(
                Source::Local,
                &client,
                Change::Sync,
                NOW + 2,
                || Ok(()),
                |_, _| panic!("revoked role write")
            )
            .is_err()
    );
    assert_eq!(
        run(&mut store, &client, Change::Read, NOW + 2)["configured"],
        true
    );
    engine.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn uncommitted_collection_never_reaches_the_provider() {
    let root = folder();
    let (server, engine) = replies(vec![
        ("/api/auth/v1/session", live()),
        ("/api/me/v1/history", history(150000)),
        ("/api/v1/track", detail()),
    ]);
    let client = local_administrator(server);
    let mut store = seeded(root.clone(), &client);
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    store.provider.origin = format!("http://{}", listener.local_addr().unwrap());
    let result = store.execute(
        Source::Local,
        &client,
        Change::Sync,
        NOW + 2,
        || Ok(()),
        |_, _| Err("Private disk unavailable".into()),
    );
    assert_eq!(result.unwrap_err(), "Private disk unavailable");
    assert!(
        listener.accept().is_err(),
        "provider dispatch preceded private publication"
    );
    assert_eq!(
        run(&mut store, &client, Change::Read, NOW + 2)["pending"],
        0
    );
    engine.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}

fn secure_store(root: std::path::PathBuf) -> Store {
    Store::new(root).with_secret_storage(crate::secret_storage_test_support::codec())
}

#[test]
fn legacy_tokens_are_migrated_and_a_missing_vault_never_falls_back_to_plaintext() {
    let root = folder();
    let (server, worker) = replies(vec![]);
    let client = local_administrator(server);
    let store = seeded(root.clone(), &client);
    let owner = crate::private_documents::owner(Source::Local, &client).unwrap();
    let path = store.document.path(&owner);
    let legacy = serde_json::to_vec(&store.document.read(&owner).unwrap().unwrap()).unwrap();
    std::fs::write(&path, &legacy).unwrap();
    assert!(
        Store::new(root.clone())
            .load(Source::Local, &client)
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), legacy);
    let reopened = secure_store(root.clone());
    let expected = store.load(Source::Local, &client).unwrap();
    let migrated = reopened.load(Source::Local, &client).unwrap();
    assert_eq!(migrated.token, expected.token);
    let bytes = std::fs::read(&path).unwrap();
    assert!(crate::secret_storage::Codec::is_sealed(&bytes));
    assert!(
        Store::new(root.clone())
            .load(Source::Local, &client)
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), bytes);
    worker.join().unwrap();
    std::fs::remove_dir_all(root).unwrap();
}
