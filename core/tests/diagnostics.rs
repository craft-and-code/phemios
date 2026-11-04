//! Exercise the public client and persisted export without a GUI, real account or audio device.
use phemios_core::{diagnostics::Journal, network::Client};
use serde_json::{Value, json};
use std::{
    io::{Read, Write},
    net::TcpListener,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[test]
fn an_actual_busy_response_retains_its_code_without_exporting_the_login_or_selection() {
    let root = std::env::temp_dir().join(format!(
        "phemios-diagnostic-http-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let journal = Journal::install(
        root.clone(),
        "1.2.3",
        &json!({"aede":"2.3.4","flaccompagnon":"3.4.5"}),
    )
    .unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let token = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
    let worker = std::thread::spawn(move || {
        for attempt in 0..6 {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut bytes = Vec::new();
            while !bytes.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                socket.read_exact(&mut byte).unwrap();
                bytes.push(byte[0]);
                assert!(bytes.len() < 8192);
            }
            let headers = String::from_utf8(bytes).unwrap();
            let length = headers
                .lines()
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("content-length:")
                        .and_then(|n| n.trim().parse::<usize>().ok())
                })
                .unwrap_or(0);
            let mut body = vec![0; length];
            socket.read_exact(&mut body).unwrap();
            let (status, body) = if attempt == 0 {
                assert!(headers.starts_with("POST /api/auth/v1/session "));
                (
                    200,
                    json!({"token":token,"account":{"id":"private-account-id","username":"private-login","role":"user"}}),
                )
            } else {
                assert!(headers.contains("private-selection"));
                (
                    503,
                    json!({"error":{"code":"request_limit","message":"private-server-detail"}}),
                )
            };
            let body = body.to_string();
            write!(socket,"HTTP/1.1 {status} Reply\r\nContent-Length: {}\r\nConnection: close\r\nContent-Type: application/json\r\n\r\n{body}",body.len()).unwrap();
        }
    });
    let client = Client::login(&server, "private-login", "private-password").unwrap();
    assert!(
        client
            .request(
                "GET",
                "/api/v1/status",
                &[("ref", "private-selection")],
                None
            )
            .is_err()
    );
    worker.join().unwrap();
    let document = journal.export().unwrap();
    for private in [
        token,
        "private-login",
        "private-password",
        "private-selection",
        "private-server-detail",
        "private-account-id",
        "127.0.0.1",
    ] {
        assert!(!document.contains(private));
    }
    let exported: Value = serde_json::from_str(&document).unwrap();
    let events = exported["events"].as_array().unwrap();
    assert_eq!(
        events
            .iter()
            .filter(|entry| entry["event"]["status"] == 503)
            .count(),
        6
    );
    assert!(
        events
            .iter()
            .any(|entry| entry["event"]["code"] == "request_limit")
    );
    std::fs::remove_dir_all(root).unwrap();
}
