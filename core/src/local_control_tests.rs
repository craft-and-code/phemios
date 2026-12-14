use super::*;
use std::io::{BufRead, BufReader};

#[test]
fn a_nonblocking_accepted_socket_waits_for_a_delayed_frame() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (mut socket, _) = listener.accept().unwrap();
    socket.set_nonblocking(true).unwrap();
    let (done, received) = std::sync::mpsc::channel();
    let worker = thread::spawn(move || {
        done.send(frame(&mut socket, 1024, Duration::from_secs(3)))
            .unwrap();
    });
    assert!(matches!(
        received.recv_timeout(Duration::from_millis(200)),
        Err(std::sync::mpsc::RecvTimeoutError::Timeout)
    ));
    writeln!(client, "{{}}").unwrap();
    assert_eq!(
        received
            .recv_timeout(Duration::from_secs(3))
            .unwrap()
            .unwrap(),
        "{}\n"
    );
    worker.join().unwrap();
}

fn exchange(descriptor: &Value, body: Value) -> Value {
    let mut socket = TcpStream::connect(descriptor["address"].as_str().unwrap()).unwrap();
    socket
        .set_read_timeout(Some(Duration::from_secs(4)))
        .unwrap();
    writeln!(socket, "{body}").unwrap();
    let mut line = String::new();
    BufReader::new(socket).read_line(&mut line).unwrap();
    serde_json::from_str(&line).unwrap()
}
#[test]
fn local_player_relay_authenticates_validates_and_retires_its_exact_registration() {
    let mut random = [0; 8];
    getrandom::fill(&mut random).unwrap();
    let root =
        std::env::temp_dir().join(format!("phemios-player-{:x}", u64::from_ne_bytes(random)));
    let path = root.join("player.json");
    let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = calls.clone();
    let handler: Handler = Arc::new(move |request| {
        count.fetch_add(1, Ordering::SeqCst);
        Ok(json!({"action":request.action,"status":"playing"}))
    });
    let first = Server::start(path.clone(), root.join("catalogue"), handler.clone()).unwrap();
    let descriptor: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    let command = json!({"action":"play","reference":"release:artist|album|/music/album"});
    let answer = exchange(
        &descriptor,
        json!({"token":descriptor["token"],"request":command}),
    );
    assert_eq!(answer["result"]["status"], "playing");
    let application = exchange(
        &descriptor,
        json!({"token":descriptor["token"],"request":{"action":"application","command":{"type":"volume","value":0.25}}}),
    );
    assert_eq!(application["ok"], true);
    assert_eq!(application["result"]["action"], "application");
    let review = exchange(
        &descriptor,
        json!({"token":descriptor["token"],"request":{"action":"application","command":{"type":"file_tags","operation":"review"}}}),
    );
    assert_eq!(review["ok"], true);
    let collection = format!("collection:collection-{}", "a".repeat(64));
    let play = exchange(
        &descriptor,
        json!({"token":descriptor["token"],"request":{"action":"play","reference":collection}}),
    );
    assert_eq!(play["ok"], true);
    for request in [
        json!({"action":"shell"}),
        json!({"action":"application","command":{"type":"volume","value":2}}),
        json!({"action":"application","command":{"type":"http","path":"/private"}}),
        json!({"action":"application","command":{"type":"file_tags","operation":"write"}}),
        json!({"action":"application","command":{"type":"file_tags","operation":"review","approval_password":"fixture"}}),
        json!({"action":"pause","command":{"type":"capabilities"}}),
        json!({"action":"pause","reference":"release:x"}),
        json!({"action":"play","reference":"file:/etc/passwd"}),
        json!({"action":"play","reference":"release:@phemios/server/foreign"}),
        json!({"action":"status","unknown":true}),
    ] {
        assert_eq!(
            exchange(
                &descriptor,
                json!({"token":descriptor["token"],"request":request})
            )["ok"],
            false
        );
    }
    assert_eq!(
        exchange(
            &descriptor,
            json!({"token":"wrong","request":{"action":"status"}})
        )["ok"],
        false
    );
    assert_eq!(calls.load(Ordering::SeqCst), 4);
    let second = Server::start(path.clone(), root.join("catalogue"), handler).unwrap();
    let replacement = fs::read(&path).unwrap();
    let fresh: Value = serde_json::from_slice(&replacement).unwrap();
    let stale_reply = exchange(
        &descriptor,
        json!({"token":descriptor["token"],"request":{"action":"status"}}),
    );
    let fresh_reply = exchange(
        &fresh,
        json!({"token":fresh["token"],"request":{"action":"status"}}),
    );
    drop(first);
    assert_eq!(fs::read(&path).unwrap(), replacement);
    drop(second);
    assert!(!path.exists());
    fs::remove_dir_all(root).unwrap();
    assert_eq!(stale_reply["ok"], false);
    assert_eq!(fresh_reply["ok"], true);
    assert_eq!(calls.load(Ordering::SeqCst), 5);
}
#[test]
fn local_player_frames_are_bounded_and_session_refusals_are_explicit() {
    let root = std::env::temp_dir().join(format!("phemios-control-bounds-{}", std::process::id()));
    let path = root.join("player.json");
    let server = Server::start(
        path.clone(),
        root.join("catalogue"),
        Arc::new(|_| Err("Session replaced".into())),
    )
    .unwrap();
    let descriptor: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    assert_eq!(
        exchange(
            &descriptor,
            json!({"token":descriptor["token"],"request":{"action":"status"}})
        )["error"],
        "Session replaced"
    );
    let mut socket = TcpStream::connect(descriptor["address"].as_str().unwrap()).unwrap();
    socket
        .set_read_timeout(Some(Duration::from_secs(4)))
        .unwrap();
    let oversized = json!({"token":descriptor["token"],"request":{"action":"play","reference":format!("release:{}", "x".repeat(17000))}});
    let _ = writeln!(socket, "{oversized}");
    let mut line = String::new();
    let closed = BufReader::new(socket).read_line(&mut line);
    assert!(
        closed.is_err() || closed.unwrap() == 0,
        "Oversized framing must close without a command reply"
    );
    // Refusal is scoped to that connection; the authenticated endpoint remains usable.
    assert_eq!(
        exchange(
            &descriptor,
            json!({"token":descriptor["token"],"request":{"action":"status"}})
        )["error"],
        "Session replaced"
    );
    drop(server);
    fs::remove_dir_all(root).unwrap();
}
