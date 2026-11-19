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
    let upgraded = saved.enable_catalogue();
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

#[test]
fn expired_grants_refresh_with_the_original_client_and_keep_the_rotated_token() {
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    let mut session = CollectionSession::from_grant(
        "fixture-client".into(),
        &json!({"access_token":"original.access","refresh_token":"original.refresh","expires_in":1800}),
        None,
    ).unwrap();
    assert!(!session.refresh(false).unwrap());
    session.expires_at = 1;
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
        let grant = r#"{"token_type":"Bearer","access_token":"new.access","refresh_token":"new.refresh","expires_in":1800,"scope":"user.read collection.read"}"#;
        write!(
            tcp,
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{grant}",
            grant.len()
        )
        .unwrap();
        body
    });
    session
        .renew(&token_agent(), &format!("http://{addr}/token"))
        .unwrap();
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
