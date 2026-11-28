use super::*;
#[test]
fn calendar_links_never_admit_credentials_local_addresses_or_cleartext() {
    assert_eq!(
        address("webcal://calendar.example/subscription.ics").unwrap(),
        "https://calendar.example/subscription.ics"
    );
    for raw in [
        "http://calendar.example/a.ics",
        "https://user:secret@calendar.example/a.ics",
        "https://127.0.0.1/a.ics",
        "https://[::1]/a.ics",
        "https://calendar.local/a.ics",
        "file:///a.ics",
        "https://calendar.example:444/a.ics",
    ] {
        assert!(address(raw).is_err(), "{raw}");
    }
}

#[test]
fn subscriptions_are_exact_owner_private_and_readers_never_receive_the_secret_url() {
    let clients = crate::private_store_test_support::clients(&[
        ("calendar-owner", "user"),
        ("other-owner", "user"),
        ("observer", "auditor"),
    ]);
    let folder = std::env::temp_dir().join(format!(
        "phemios-calendar-private-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let store =
        Store::new(folder.clone()).with_secret_storage(crate::secret_storage_test_support::codec());
    let secret = "https://calendar.example/private-token/calendar.ics";
    let list = store
        .change(Source::Local, &clients[0], None, "Personal", secret)
        .unwrap();
    assert_eq!(list[0]["name"], "Personal");
    assert!(!list.to_string().contains("token"));
    assert_eq!(
        store.selected_url(Source::Local, &clients[0], 1).unwrap(),
        secret
    );
    assert_eq!(store.list(Source::Local, &clients[1]).unwrap(), json!([]));
    assert!(store.selected_url(Source::Local, &clients[1], 1).is_err());
    assert!(
        store
            .change(Source::Local, &clients[2], None, "Read only", secret)
            .is_err()
    );
    let reopened =
        Store::new(folder.clone()).with_secret_storage(crate::secret_storage_test_support::codec());
    assert_eq!(reopened.list(Source::Local, &clients[0]).unwrap(), list);
    assert_eq!(
        reopened
            .change(Source::Local, &clients[0], Some(1), "", "")
            .unwrap(),
        json!([])
    );
    std::fs::remove_dir_all(folder).unwrap();
}
