//! Test-only authenticated client for isolated loopback transports.
pub(crate) fn client(server: String) -> super::Client {
    super::Client {
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        playback_tls: None,
        artwork_parental: Default::default(),
        agent: super::agent(),
        server,
        token: "fictional".into(),
        account: serde_json::json!({"role":"user"}),
    }
}

pub(crate) fn native_album_client(server: String) -> super::Client {
    let mut client = client(server);
    client.native_album_normalization = true;
    client
}

pub(crate) fn native_album_reuse_client(server: String) -> super::Client {
    let mut client = native_album_client(server);
    client.native_album_normalization_reuse = true;
    client
}

/// Finite isolated replies fail with a bounded timeout instead of hanging after an omitted read.
pub(crate) fn replies(
    rows: Vec<(&'static str, serde_json::Value)>,
) -> (String, std::thread::JoinHandle<()>) {
    use std::io::{Read, Write};
    use std::time::{Duration, Instant};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let authority = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for (path, reply) in rows {
            let deadline = Instant::now() + Duration::from_secs(5);
            let (mut stream, _) = loop {
                match listener.accept() {
                    Ok(stream) => break stream,
                    Err(error)
                        if error.kind() == std::io::ErrorKind::WouldBlock
                            && Instant::now() < deadline =>
                    {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Err(error) => panic!("missing snapshot read: {error}"),
                }
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                header.push(byte[0]);
                assert!(header.len() < 8192);
            }
            assert!(
                String::from_utf8(header)
                    .unwrap()
                    .starts_with(&format!("GET {path}?"))
            );
            let body = reply.to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
    });
    (authority, worker)
}

/// The original local administrator owns retained private documents across login renames.
pub(crate) fn local_administrator(server: String) -> super::Client {
    let mut client = client(server);
    client.account = serde_json::json!({"id":"local","username":"operator","role":"admin"});
    client
}

/// Fictional named account for explicit live-policy request fixtures.
pub(crate) fn named_account(
    server: String,
    id: &str,
    role: &str,
    parental_enabled: bool,
) -> super::Client {
    let mut value = client(server);
    value.account =
        serde_json::json!({"id":id,"username":id,"role":role,"parental_enabled":parental_enabled});
    value
}

/// A finite authenticated endpoint with one fixed status, including retired sessions.
pub(crate) fn status_response(
    method: &'static str,
    path: &'static str,
    status: u16,
) -> (String, std::thread::JoinHandle<()>) {
    use std::io::{Read, Write};
    use std::time::{Duration, Instant};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let authority = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(5);
        let (mut stream, _) = loop {
            match listener.accept() {
                Ok(stream) => break stream,
                Err(error)
                    if error.kind() == std::io::ErrorKind::WouldBlock
                        && Instant::now() < deadline =>
                {
                    std::thread::sleep(Duration::from_millis(2))
                }
                Err(error) => panic!("missing session request: {error}"),
            }
        };
        stream.set_nonblocking(false).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut header = Vec::new();
        while !header.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            header.push(byte[0]);
            assert!(header.len() < 8192);
        }
        assert!(
            String::from_utf8(header)
                .unwrap()
                .starts_with(&format!("{method} {path} HTTP/1.1"))
        );
        let body = if status == 204 {
            ""
        } else {
            r#"{"error":{"code":"invalid_session","message":"private detail"}}"#
        };
        write!(
            stream,
            "HTTP/1.1 {status} Fixture\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
    });
    (authority, worker)
}

/// An independent fictional login on the same authority.
#[cfg(target_os = "macos")]
pub(crate) fn replacement_session(client: &super::Client) -> super::Client {
    let mut next = client.clone();
    next.token.push_str("-replacement");
    next
}
