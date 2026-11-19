use super::*;
use std::{net::TcpListener, thread};
use tungstenite::{
    Message,
    protocol::frame::{
        Frame,
        coding::{Data, OpCode},
    },
};

// Implement the library callback: its fixed response/error types are not application errors.
struct Authenticated;
impl tungstenite::handshake::server::Callback for Authenticated {
    fn on_request(
        self,
        request: &tungstenite::handshake::server::Request,
        response: tungstenite::handshake::server::Response,
    ) -> Result<
        tungstenite::handshake::server::Response,
        tungstenite::handshake::server::ErrorResponse,
    > {
        assert_eq!(request.uri().path(), "/api/me/v1/playback");
        assert_eq!(request.headers()["Authorization"], "Bearer fictional");
        Ok(response)
    }
}

fn peer(
    send: impl FnOnce(WebSocket<TcpStream>) + Send + 'static,
) -> (Socket, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let task = thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        tcp.set_write_timeout(Some(Duration::from_secs(3))).unwrap();
        let socket = tungstenite::accept_hdr(tcp, Authenticated).unwrap();
        send(socket);
    });
    (connect(&client).unwrap(), task)
}

fn read(socket: &mut Socket) -> Result<Message, tungstenite::Error> {
    let deadline = std::time::Instant::now() + Duration::from_secs(3);
    loop {
        match socket.read() {
            Err(error) if transient(&error) && std::time::Instant::now() < deadline => {}
            result => return result,
        }
    }
}

#[test]
fn authenticated_transport_retains_small_buffers_and_bounded_timeouts() {
    let (mut socket, task) = peer(|mut socket| {
        assert_eq!(socket.read().unwrap().into_text().unwrap(), "start");
        socket.send(Message::Ping(vec![1, 2, 3].into())).unwrap();
        assert_eq!(socket.read().unwrap(), Message::Pong(vec![1, 2, 3].into()));
        socket.send(Message::Text("saved".into())).unwrap();
    });
    let config = socket.get_config();
    assert_eq!(config.read_buffer_size, 4096);
    assert_eq!(config.write_buffer_size, 0);
    assert_eq!(config.max_write_buffer_size, 65536);
    assert_eq!(config.max_message_size, Some(32768));
    assert_eq!(config.max_frame_size, Some(32768));
    let MaybeTlsStream::Plain(tcp) = socket.get_ref() else {
        panic!("expected isolated cleartext loopback");
    };
    assert_eq!(tcp.read_timeout().unwrap(), Some(Duration::from_millis(20)));
    assert_eq!(tcp.write_timeout().unwrap(), Some(Duration::from_secs(2)));
    socket.send(Message::Text("start".into())).unwrap();
    assert_eq!(
        read(&mut socket).unwrap(),
        Message::Ping(vec![1, 2, 3].into())
    );
    socket.flush().unwrap();
    assert_eq!(read(&mut socket).unwrap().into_text().unwrap(), "saved");
    task.join().unwrap();
}

#[test]
fn transport_accepts_exactly_32_kib_but_rejects_an_oversized_frame() {
    for size in [32768, 32769] {
        let (mut socket, task) = peer(move |mut socket| {
            socket.send(Message::Binary(vec![7; size].into())).unwrap();
        });
        let result = read(&mut socket);
        if size == 32768 {
            assert_eq!(result.unwrap(), Message::Binary(vec![7; size].into()));
        } else {
            assert!(
                matches!(result, Err(tungstenite::Error::Capacity(_))),
                "{result:?}"
            );
        }
        task.join().unwrap();
    }
}

#[test]
fn fragmentation_cannot_bypass_the_32_kib_message_limit() {
    for size in [32768, 32769] {
        let (mut socket, task) = peer(move |mut socket| {
            socket
                .send(Message::Frame(Frame::message(
                    vec![4; 16384],
                    OpCode::Data(Data::Binary),
                    false,
                )))
                .unwrap();
            socket
                .send(Message::Frame(Frame::message(
                    vec![4; size - 16384],
                    OpCode::Data(Data::Continue),
                    true,
                )))
                .unwrap();
        });
        let result = read(&mut socket);
        if size == 32768 {
            assert_eq!(result.unwrap(), Message::Binary(vec![4; size].into()));
        } else {
            assert!(
                matches!(result, Err(tungstenite::Error::Capacity(_))),
                "{result:?}"
            );
        }
        task.join().unwrap();
    }
}

// Tungstenite fixes this callback error type; no production error is enlarged.
#[allow(clippy::result_large_err)]
#[test]
fn handshake_errors_distinguish_busy_servers_from_refused_sessions() {
    for status in [401, 403, 429, 503] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let task = thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let callback =
                |_: &tungstenite::handshake::server::Request,
                 _: tungstenite::handshake::server::Response| {
                    Err(tungstenite::http::Response::builder()
                        .status(status)
                        .body(Some("untrusted server-controlled detail".to_owned()))
                        .unwrap())
                };
            assert!(tungstenite::accept_hdr(tcp, callback).is_err());
        });
        let error = connect(&client).unwrap_err();
        task.join().unwrap();
        let expected = match status {
            401 => "Session absente ou expirée. Reconnectez-vous.",
            403 => "Votre compte ne permet pas cette opération.",
            429 | 503 => "Aède est occupé. Réessayez dans quelques instants.",
            _ => unreachable!(),
        };
        assert_eq!(error, expected, "HTTP {status}");
    }
}

#[test]
fn a_busy_handshake_can_recover_before_sending_one_start() {
    use std::io::Write;
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (stop, stopped) = std::sync::mpsc::channel();
    let peer = thread::spawn(move || {
        let deadline = std::time::Instant::now() + Duration::from_secs(4);
        let mut attempts = 0;
        loop {
            if stopped.try_recv().is_ok() {
                return (attempts, 0);
            }
            let tcp = match listener.accept() {
                Ok((tcp, _)) => tcp,
                Err(error)
                    if error.kind() == std::io::ErrorKind::WouldBlock
                        && std::time::Instant::now() < deadline =>
                {
                    thread::sleep(Duration::from_millis(2));
                    continue;
                }
                Err(error) => panic!("missing upgrade: {error}"),
            };
            tcp.set_nonblocking(false).unwrap();
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            attempts += 1;
            if attempts <= 2 {
                let mut tcp = tcp;
                let mut header = Vec::new();
                use std::io::Read;
                while !header.ends_with(b"\r\n\r\n") {
                    let mut byte = [0];
                    tcp.read_exact(&mut byte).unwrap();
                    header.push(byte[0]);
                    assert!(header.len() < 8192);
                }
                // The JSON body can arrive in a later packet. The handshake sees
                // only the header bytes and must still recognise capacity refusal.
                tcp.write_all(
                    b"HTTP/1.1 503 Busy\r\nAede-Error-Code: playback_busy\r\nContent-Length: 34\r\nConnection: close\r\n\r\n{",
                )
                .unwrap();
            } else {
                let mut socket = tungstenite::accept_hdr(tcp, Authenticated).unwrap();
                assert_eq!(socket.read().unwrap().into_text().unwrap(), "start");
                return (attempts, 1);
            }
        }
    });
    let result = connect(&client);
    let success = result.is_ok();
    if let Ok(mut socket) = result {
        socket.send(Message::Text("start".into())).unwrap();
    }
    // The peer can exit immediately after receiving Start, before this cleanup signal.
    let _ = stop.send(());
    let (attempts, starts) = peer.join().unwrap();
    assert!(success, "one Play must wait for bounded handshake capacity");
    assert_eq!((attempts, starts), (3, 1));
}

#[test]
fn only_known_temporary_admission_codes_can_retry_an_upgrade() {
    for code in [
        "playback_busy",
        "authentication_busy",
        "inspection_busy",
        "personal_busy",
    ] {
        for status in [429, 503] {
            assert!(capacity_refusal(status, Some(code)));
        }
        for status in [400, 401, 403, 409, 500] {
            assert!(!capacity_refusal(status, Some(code)));
        }
    }
    for code in [
        "accounts_unavailable",
        "session_limit",
        "login_limited",
        "unknown",
    ] {
        assert!(!capacity_refusal(503, Some(code)));
    }
    assert!(!capacity_refusal(503, None));
}

#[test]
fn older_upgrade_refusals_can_use_a_complete_bounded_json_body() {
    let valid = br#"{"error":{"code":"playback_busy"}}"#;
    let response = refusal_body(Some(valid)).unwrap();
    assert!(capacity_refusal(503, response["error"]["code"].as_str()));
    assert!(refusal_body(Some(b"not JSON")).is_none());
    assert!(refusal_body(Some(&vec![b' '; 8193])).is_none());
}

#[test]
fn cancelling_after_a_busy_upgrade_refusal_does_not_dispatch_another_connection() {
    use std::io::{Read, Write};
    use std::sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    };
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let active = Arc::new(AtomicBool::new(true));
    let retire = active.clone();
    let peer = thread::spawn(move || {
        let mut tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut header = Vec::new();
        while !header.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            tcp.read_exact(&mut byte).unwrap();
            header.push(byte[0]);
            assert!(header.len() < 8192);
        }
        retire.store(false, Ordering::Release);
        let body = r#"{"error":{"code":"authentication_busy"}}"#;
        write!(
            tcp,
            "HTTP/1.1 503 Busy\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
        listener.set_nonblocking(true).unwrap();
        thread::sleep(Duration::from_millis(200));
        assert!(
            listener.accept().is_err(),
            "retired preparation must not reconnect"
        );
    });
    let result = connect_admitted(&client, || {
        if active.load(Ordering::Acquire) {
            Ok(())
        } else {
            Err("fixture cancelled".into())
        }
    });
    peer.join().unwrap();
    assert_eq!(result.err().unwrap(), "fixture cancelled");
}

#[test]
fn persistent_capacity_refusals_stop_after_three_unupgraded_attempts() {
    use std::io::{Read, Write};
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (stop, stopped) = std::sync::mpsc::channel();
    let peer = thread::spawn(move || {
        let mut attempts = 0;
        let deadline = std::time::Instant::now() + Duration::from_secs(4);
        while stopped.try_recv().is_err() && std::time::Instant::now() < deadline {
            let mut tcp = match listener.accept() {
                Ok((tcp, _)) => tcp,
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(2));
                    continue;
                }
                Err(e) => panic!("accept failed: {e}"),
            };
            tcp.set_nonblocking(false).unwrap();
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                tcp.read_exact(&mut byte).unwrap();
                header.push(byte[0]);
                assert!(header.len() < 8192);
            }
            attempts += 1;
            tcp.write_all(
                b"HTTP/1.1 503 Busy\r\nAede-Error-Code: playback_busy\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            )
            .unwrap();
        }
        attempts
    });
    let result = connect(&client);
    stop.send(()).unwrap();
    assert_eq!(peer.join().unwrap(), 3);
    assert!(
        result
            .err()
            .unwrap()
            .contains("Toutes les connexions de lecture")
    );
}
