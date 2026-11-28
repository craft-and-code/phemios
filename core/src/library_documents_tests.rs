use super::*;
use std::io::{Read, Write};
fn transport(replies: Vec<Value>) -> (Client, std::thread::JoinHandle<Vec<Value>>) {
    transport_at(replies, "/api/admin/v1/library-tools/documents")
}
fn transport_at(
    replies: Vec<Value>,
    route: &'static str,
) -> (Client, std::thread::JoinHandle<Vec<Value>>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let client = crate::network::test_support::local_administrator(format!(
        "http://{}",
        listener.local_addr().unwrap()
    ));
    let worker = std::thread::spawn(move || {
        let mut requests = Vec::new();
        for reply in replies {
            let deadline = Instant::now() + Duration::from_secs(5);
            let mut stream = loop {
                match listener.accept() {
                    Ok((s, _)) => break s,
                    Err(e)
                        if e.kind() == std::io::ErrorKind::WouldBlock
                            && Instant::now() < deadline =>
                    {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Err(e) => panic!("missing request: {e}"),
                }
            };
            // Accepted sockets can inherit the listener's nonblocking flag on macOS.
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut b = [0];
                stream.read_exact(&mut b).unwrap();
                header.push(b[0]);
                assert!(header.len() < 8192);
            }
            let header = String::from_utf8(header).unwrap();
            assert!(header.starts_with(&format!("POST {route}")));
            let length = header
                .lines()
                .find_map(|l| {
                    l.split_once(':')
                        .filter(|(k, _)| k.eq_ignore_ascii_case("content-length"))
                        .map(|(_, v)| v.trim().parse::<usize>().unwrap())
                })
                .unwrap();
            let mut body = vec![0; length];
            stream.read_exact(&mut body).unwrap();
            requests.push(serde_json::from_slice(&body).unwrap());
            let body = reply.to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
        requests
    });
    (client, worker)
}
fn preview() -> Value {
    json!({"applied":false,"revision":"1111111111111111","document_revision":"2222222222222222","summary":{"catalog":"replace","accounts":"replace","made_at":123}})
}
#[test]
fn consent_retains_immutable_bytes_and_never_returns_credentials_to_the_webview() {
    let (client, worker) = transport(vec![
        preview(),
        json!({"applied":true,"reconnect_required":true,"summary":{"accounts":"replace"}}),
    ]);
    let mut store = Store::default();
    let text = "fictional private account verifier";
    let shown = store
        .stage(
            &client,
            Source::Local,
            "session1",
            Kind::Backup,
            text.into(),
            || Ok(()),
        )
        .unwrap();
    assert!(!shown.to_string().contains(text));
    assert!(shown.get("revision").is_none());
    let ticket = shown["ticket"].as_u64().unwrap();
    assert!(
        store
            .apply(&client, Source::Server, "session1", ticket, || Ok(()))
            .is_err()
    );
    assert!(
        store
            .apply(&client, Source::Local, "session2", ticket, || Ok(()))
            .is_err()
    );
    store.cancel(Source::Local, "session2", ticket);
    let reply = store
        .apply(&client, Source::Local, "session1", ticket, || Ok(()))
        .unwrap();
    assert_eq!(reply["reconnect_required"], true);
    assert!(
        store
            .apply(&client, Source::Local, "session1", ticket, || Ok(()))
            .is_err()
    );
    let requests = worker.join().unwrap();
    assert_eq!(requests[0]["apply"], false);
    assert_eq!(requests[1]["apply"], true);
    assert_eq!(requests[1]["document"], text);
    assert_eq!(requests[1]["revision"], "1111111111111111");
    assert_eq!(requests[1]["preserve_local_admin"], true);
}
#[test]
fn cancelled_expired_or_replaced_previews_cannot_be_applied() {
    let (client, worker) = transport(vec![preview(), preview()]);
    let mut store = Store::default();
    let shown = store
        .stage(
            &client,
            Source::Server,
            "one",
            Kind::Sources,
            "{}".into(),
            || Ok(()),
        )
        .unwrap();
    let ticket = shown["ticket"].as_u64().unwrap();
    store.cancel(Source::Server, "one", ticket);
    assert!(
        store
            .apply(&client, Source::Server, "one", ticket, || Ok(()))
            .is_err()
    );
    store
        .stage(
            &client,
            Source::Server,
            "one",
            Kind::Rules,
            "{}".into(),
            || Ok(()),
        )
        .unwrap();
    store.staged.as_mut().unwrap().created = Instant::now() - Duration::from_secs(901);
    assert!(
        store
            .apply(&client, Source::Server, "one", ticket + 1, || Ok(()))
            .is_err()
    );
    assert_eq!(worker.join().unwrap().len(), 2);
}
#[test]
fn arbitrary_server_text_is_not_an_import_summary() {
    assert!(checked_summary(&json!({"password_hash":"secret"})).is_err());
    assert!(checked_summary(&json!({"catalog":"untrusted raw error"})).is_err());
    assert!(Kind::parse("../accounts.json").is_err());
}

#[test]
fn personal_documents_use_the_account_route_without_installation_credential_options() {
    let (client, worker) = transport_at(
        vec![
            json!({"applied":false,"revision":"1111111111111111","document_revision":"2222222222222222","summary":{"personal":"replace","annotations":2,"photos":1}}),
            json!({"applied":true,"reconnect_required":false,"summary":{"personal":"replace"}}),
        ],
        "/api/me/v1/backup",
    );
    let mut documents = Store::default();
    let preview = documents
        .stage(
            &client,
            Source::Local,
            "captured-login",
            Kind::Account,
            "fictional personal document".into(),
            || Ok(()),
        )
        .unwrap();
    assert!(!preview.to_string().contains("fictional personal document"));
    let applied = documents
        .apply(
            &client,
            Source::Local,
            "captured-login",
            preview["ticket"].as_u64().unwrap(),
            || Ok(()),
        )
        .unwrap();
    assert_eq!(applied["reconnect_required"], false);
    for request in worker.join().unwrap() {
        assert_eq!(request["kind"], "account");
        assert_eq!(request["preserve_local_admin"], false);
        assert!(request.get("owner").is_none());
    }
}
