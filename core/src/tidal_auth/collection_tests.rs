use super::*;
use serde_json::json;

#[test]
fn a_grant_round_trips_through_the_private_document_and_requires_refresh() {
    let grant = json!({"access_token":"fixture.access", "refresh_token":"fixture.refresh", "expires_in":1800});
    let saved = CollectionSession::from_grant("fixture".into(), &grant, None).unwrap();
    let read = CollectionSession::open(&saved.private_bytes().unwrap()).unwrap();
    assert_eq!(read.client_id, "fixture");
    assert_eq!(read.access_token, "fixture.access");
    assert_eq!(read.refresh_token, "fixture.refresh");
    assert_eq!(read.expires_at, saved.expires_at);
    let mut legacy = serde_json::to_value(&saved).unwrap();
    legacy.as_object_mut().unwrap().remove("catalogue");
    assert!(
        !CollectionSession::open(&serde_json::to_vec(&legacy).unwrap())
            .unwrap()
            .has_catalogue()
    );
    let upgraded = saved.enable_catalogue(&grant);
    assert!(
        CollectionSession::open(&upgraded.private_bytes().unwrap())
            .unwrap()
            .has_catalogue()
    );

    let update = json!({"access_token":"next.access", "expires_in":1800});
    assert!(CollectionSession::from_grant("fixture".into(), &update, None).is_err());
    let renewed =
        CollectionSession::from_grant(read.client_id, &update, Some(&read.refresh_token)).unwrap();
    assert_eq!(renewed.access_token, "next.access");
    assert_eq!(renewed.refresh_token, "fixture.refresh");
    let rotated =
        CollectionSession::from_grant(renewed.client_id, &grant, Some("obsolete")).unwrap();
    assert_eq!(rotated.refresh_token, "fixture.refresh");
    assert!(CollectionSession::open(br#"{"client_id":"broken"}"#).is_err());
}

fn token_reply(
    status: &'static str,
    grant: &'static str,
) -> (String, std::thread::JoinHandle<Vec<u8>>) {
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let peer = std::thread::spawn(move || {
        let mut tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(std::time::Duration::from_secs(3)))
            .unwrap();
        let mut reader = BufReader::new(&mut tcp);
        let mut line = String::new();
        let mut length = 0;
        loop {
            line.clear();
            assert_ne!(reader.read_line(&mut line).unwrap(), 0);
            if line == "\r\n" {
                break;
            }
            if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                length = value.trim().parse().unwrap();
            }
        }
        let mut body = vec![0; length];
        reader.read_exact(&mut body).unwrap();
        write!(
            tcp,
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{grant}",
            grant.len()
        )
        .unwrap();
        body
    });
    (format!("http://{addr}/token"), peer)
}

#[test]
fn expired_grants_refresh_with_the_original_client_and_keep_the_rotated_token() {
    let mut session = CollectionSession::from_grant(
        "fixture-client".into(),
        &json!({"access_token":"original.access","refresh_token":"original.refresh","expires_in":1800}),
        None,
    ).unwrap();
    assert!(!session.refresh(false).unwrap());
    session.expires_at = 1;
    let grant = r#"{"token_type":"Bearer","access_token":"new.access","refresh_token":"new.refresh","expires_in":1800,"scope":"user.read collection.read"}"#;
    let (endpoint, peer) = token_reply("200 OK", grant);
    session.renew(&token_agent(), &endpoint).unwrap();
    let body = peer.join().unwrap();
    let fields: std::collections::BTreeMap<_, _> = url::form_urlencoded::parse(&body).collect();
    assert_eq!(fields.len(), 3);
    assert_eq!(fields["grant_type"], "refresh_token");
    assert_eq!(fields["client_id"], "fixture-client");
    assert_eq!(fields["refresh_token"], "original.refresh");
    assert_eq!(session.access_token(), "new.access");
    assert_eq!(
        CollectionSession::open(&session.private_bytes().unwrap())
            .unwrap()
            .refresh_token,
        "new.refresh"
    );
}

#[test]
fn reduced_permissions_require_new_consent_while_service_failures_can_be_retried() {
    let grant = json!({"access_token":"original.access", "refresh_token":"original.refresh", "expires_in":1800});
    let mut session = CollectionSession::from_grant("fixture".into(), &grant, None)
        .unwrap()
        .enable_catalogue(&grant);
    let original = session.private_bytes().unwrap();
    let reduced = r#"{"token_type":"Bearer","access_token":"new.access","refresh_token":"new.refresh","expires_in":1800,"scope":"user.read collection.read search.read"}"#;
    for (status, body, expected) in [
        ("200 OK", reduced, RECONNECT),
        ("401 Unauthorized", "{}", RECONNECT),
        (
            "503 Service Unavailable",
            "{}",
            "Le service de connexion TIDAL est indisponible.",
        ),
    ] {
        let (endpoint, peer) = token_reply(status, body);
        let error = session.renew(&token_agent(), &endpoint).unwrap_err();
        peer.join().unwrap();
        assert_eq!(error, expected);
        assert_eq!(session.private_bytes().unwrap(), original);
    }
}

#[test]
fn entitlements_consent_is_optional_and_old_or_reduced_grants_keep_the_catalogue() {
    let base = r#"{"client_id":"fixture","access_token":"a","refresh_token":"r","expires_at":10,"catalogue":true}"#;
    let mut old = CollectionSession::open(base.as_bytes()).unwrap();
    assert!(old.has_catalogue());
    assert!(!old.has_entitlements());
    let grant = r#"{"token_type":"Bearer","access_token":"a","expires_in":120,"scope":"user.read collection.read search.read recommendations.read"}"#;
    let (url, peer) = token_reply("200 OK", grant);
    old.renew(&token_agent(), &url).unwrap();
    peer.join().unwrap();
    assert!(old.has_catalogue() && !old.has_entitlements());
    let declined = old.enable_catalogue(&serde_json::from_str(grant).unwrap());
    assert!(!declined.has_entitlements());
    let mut approved = declined.enable_catalogue(&json!({"scope":"user.read collection.read search.read recommendations.read entitlements.read"}));
    assert!(
        CollectionSession::open(&approved.private_bytes().unwrap())
            .unwrap()
            .has_entitlements()
    );
    let (url, peer) = token_reply(
        "200 OK",
        r#"{"token_type":"Bearer","access_token":"b","expires_in":120}"#,
    );
    approved.renew(&token_agent(), &url).unwrap();
    peer.join().unwrap();
    assert!(approved.has_entitlements());
    let (url, peer) = token_reply("200 OK", grant);
    approved.renew(&token_agent(), &url).unwrap();
    peer.join().unwrap();
    assert!(approved.has_catalogue() && !approved.has_entitlements());
}
