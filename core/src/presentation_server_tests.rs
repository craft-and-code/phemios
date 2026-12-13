use super::*;
#[test]
fn serves_only_the_current_capability_and_named_hls_resources() {
    let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
    let retained = seen.clone();
    let server = PresentationServer::start(
        Ipv4Addr::LOCALHOST,
        Arc::new(move |name| {
            retained.lock().unwrap().push(name.to_owned());
            Some(b"fixture".to_vec())
        }),
    )
    .unwrap();
    let delivery = server.delivery();
    let uri: url::Url = server.url().parse().unwrap();
    for (path, method, good) in [
        (uri.path().to_owned(), "GET", true),
        (
            uri.path().replace("index.m3u8", "segment-1.m4s"),
            "HEAD",
            true,
        ),
        ("/index.m3u8".into(), "GET", false),
        (uri.path().replace("index.m3u8", "../private"), "GET", false),
        (uri.path().to_owned(), "POST", false),
    ] {
        let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
        write!(
            socket,
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\n\r\n"
        )
        .unwrap();
        let mut reply = String::new();
        socket.read_to_string(&mut reply).unwrap();
        assert_eq!(reply.starts_with("HTTP/1.1 200"), good);
        assert_eq!(reply.ends_with("fixture"), good && method == "GET");
    }
    assert!(delivery.playlist_sent());
    assert!(!delivery.segment_sent());
    let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
    write!(
        socket,
        "GET {} HTTP/1.1\r\nHost: localhost\r\n\r\n",
        uri.path().replace("index.m3u8", "segment-2.m4s")
    )
    .unwrap();
    let mut response = String::new();
    socket.read_to_string(&mut response).unwrap();
    assert!(response.starts_with("HTTP/1.1 200"));
    assert!(delivery.segment_sent());
    assert_eq!(
        seen.lock().unwrap().as_slice(),
        ["index.m3u8", "segment-1.m4s", "segment-2.m4s"]
    );
    drop(server);
    assert!(TcpStream::connect(("127.0.0.1", uri.port().unwrap())).is_err());
}
#[test]
fn airplay_serves_hls_fragments_with_the_segment_media_type() {
    let resource: Resource = Arc::new(|_| Some(b"fixture".to_vec()));
    let airplay = PresentationServer::start_airplay(Ipv4Addr::LOCALHOST, resource.clone()).unwrap();
    let cast = PresentationServer::start(Ipv4Addr::LOCALHOST, resource).unwrap();
    for (server, segment_type) in [(airplay, "video/iso.segment"), (cast, "video/mp4")] {
        let uri: url::Url = server.url().parse().unwrap();
        for (name, mime) in [
            ("index.m3u8", "application/vnd.apple.mpegurl"),
            ("init.mp4", "video/mp4"),
            ("segment-1.m4s", segment_type),
        ] {
            let path = uri.path().replace("index.m3u8", name);
            let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
            write!(socket, "GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
            let mut response = String::new();
            socket.read_to_string(&mut response).unwrap();
            assert!(response.starts_with("HTTP/1.1 200"), "{name}: {response}");
            assert!(
                response.contains(&format!("Content-Type: {mime}\r\n")),
                "{name}: {response}"
            );
        }
    }
}

#[test]
fn rejects_foreign_peers_and_public_bind_addresses() {
    assert!(!local_peer("8.8.8.8:80".parse().unwrap()));
    assert!(PresentationServer::start("0.0.0.0".parse().unwrap(), Arc::new(|_| None)).is_err());
    assert!(admitted("GET /cap/segment-.m4s HTTP/1.1\r\n\r\n", "cap").is_none());
    assert!(admitted("GET /cap/index.m3u8?anything HTTP/1.1\r\n\r\n", "cap").is_none());
}
#[test]
fn permits_cast_preflight_for_range_reads_only_under_the_current_capability() {
    let seen = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = seen.clone();
    let server = PresentationServer::start(
        Ipv4Addr::LOCALHOST,
        Arc::new(move |_| {
            count.fetch_add(1, Ordering::Relaxed);
            Some(b"fixture".to_vec())
        }),
    )
    .unwrap();
    let uri: url::Url = server.url().parse().unwrap();
    for (path, good) in [
        (uri.path().to_owned(), true),
        ("/index.m3u8".to_owned(), false),
    ] {
        let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
        write!(socket, "OPTIONS {path} HTTP/1.1\r\nHost: localhost\r\nOrigin: https://receiver.example\r\nAccess-Control-Request-Method: GET\r\nAccess-Control-Request-Headers: Range, Content-Type\r\n\r\n").unwrap();
        let mut reply = String::new();
        socket.read_to_string(&mut reply).unwrap();
        assert_eq!(reply.starts_with("HTTP/1.1 204"), good);
        if good {
            let reply = reply.to_ascii_lowercase();
            assert!(reply.contains("access-control-allow-origin: *\r\n"));
            assert!(reply.contains("access-control-allow-methods: get, head, options\r\n"));
            assert!(reply.contains(
                "access-control-allow-headers: content-type, accept-encoding, range\r\n"
            ));
            assert!(reply.ends_with("\r\n\r\n"));
        }
    }
    assert_eq!(seen.load(Ordering::Relaxed), 0);
}

#[test]
fn serves_the_cast_child_playlist_as_hls_only_with_its_capability() {
    let server = PresentationServer::start(
        Ipv4Addr::LOCALHOST,
        Arc::new(|name| (name == "stream.m3u8").then(|| b"#EXTM3U\n".to_vec())),
    )
    .unwrap();
    let uri: url::Url = server.url().parse().unwrap();
    for (path, good) in [
        (uri.path().replace("index.m3u8", "stream.m3u8"), true),
        ("/stream.m3u8".into(), false),
        (uri.path().replace("index.m3u8", "other.m3u8"), false),
    ] {
        let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
        write!(socket, "GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
        let mut response = String::new();
        socket.read_to_string(&mut response).unwrap();
        assert_eq!(response.starts_with("HTTP/1.1 200"), good);
        if good {
            assert!(response.contains("Content-Type: application/vnd.apple.mpegurl\r\n"));
            assert!(response.ends_with("#EXTM3U\n"));
        }
    }
}

#[test]
fn records_which_cast_gets_completed_and_why_requests_were_not_served() {
    let server = PresentationServer::start(
        Ipv4Addr::LOCALHOST,
        Arc::new(|name| (name != "segment-9.m4s").then(|| b"fixture".to_vec())),
    )
    .unwrap();
    let delivery = server.delivery();
    let uri: url::Url = server.url().parse().unwrap();
    for (method, name) in [
        ("OPTIONS", "index.m3u8"),
        ("HEAD", "init.mp4"),
        ("GET", "index.m3u8"),
        ("GET", "stream.m3u8"),
        ("GET", "stream.m3u8"),
        ("GET", "init.mp4"),
        ("GET", "segment-9.m4s"),
        ("GET", "segment-10.m4s"),
        ("GET", "unauthorized"),
    ] {
        let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
        let path = uri.path().replace("index.m3u8", name);
        let range = if name == "segment-10.m4s" {
            "RaNGe: bytes=0-9\r\n"
        } else {
            ""
        };
        write!(
            socket,
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\n{range}\r\n"
        )
        .unwrap();
        socket.read_to_end(&mut Vec::new()).unwrap();
    }
    drop(server);
    let report = delivery.snapshot();
    assert_eq!((report.index.requested, report.index.sent), (1, 1));
    assert_eq!((report.variant.requested, report.variant.sent), (2, 2));
    assert_eq!((report.init.requested, report.init.sent), (1, 1));
    assert_eq!((report.fragments.requested, report.fragments.sent), (2, 1));
    assert_eq!((report.head, report.options), (1, 1));
    assert_eq!(report.range_requests, 1);
    assert_eq!(
        (report.missing, report.rejected, report.io_errors),
        (1, 1, 0)
    );
}

#[test]
fn sends_the_whole_large_fragment_when_the_receiver_reads_after_the_socket_buffer_fills() {
    let (ready, requested) = std::sync::mpsc::channel();
    let fragment = vec![0x7a; 8 * 1024 * 1024];
    let expected = fragment.clone();
    let server = PresentationServer::start(
        Ipv4Addr::LOCALHOST,
        Arc::new(move |_| {
            ready.send(()).unwrap();
            Some(fragment.clone())
        }),
    )
    .unwrap();
    let uri: url::Url = server.url().parse().unwrap();
    let mut socket = TcpStream::connect(("127.0.0.1", uri.port().unwrap())).unwrap();
    let path = uri.path().replace("index.m3u8", "segment-2.m4s");
    write!(socket, "GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
    requested.recv_timeout(Duration::from_secs(2)).unwrap();
    thread::sleep(Duration::from_millis(180));
    let mut response = Vec::new();
    socket.read_to_end(&mut response).unwrap();
    let start = response
        .windows(4)
        .position(|bytes| bytes == b"\r\n\r\n")
        .unwrap()
        + 4;
    assert_eq!(response.len() - start, expected.len());
    assert!(response[start..] == expected);
    let delivery = server.delivery();
    drop(server);
    assert_eq!(delivery.snapshot().fragments.sent, 1);
    let report = delivery.snapshot();
    assert_eq!(
        (report.io_errors, report.disconnects, report.write_timeouts),
        (0, 0, 0)
    );
    assert_eq!(report.max_fragment_bytes, expected.len() as u64);
    assert_eq!(report.fragment_bytes_written, expected.len() as u64);
}

#[test]
fn retiring_the_share_stops_a_client_still_sending_the_request_headers() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (socket, _) = listener.accept().unwrap();
    let retiring = Arc::new(AtomicBool::new(false));
    let stop = retiring.clone();
    let (done, closed) = std::sync::mpsc::channel();
    let worker = thread::spawn(move || {
        let result = respond(
            socket,
            "cap",
            Arc::new(|_| None),
            &stop,
            &PresentationDelivery::default(),
            false,
        );
        done.send(result).unwrap();
    });
    client.write_all(b"GET /cap/").unwrap();
    retiring.store(true, Ordering::Release);
    // Retirement may already have closed the connection after the first read.
    let _ = client.write_all(b"index.m3u8");
    assert!(
        closed
            .recv_timeout(Duration::from_millis(700))
            .unwrap()
            .is_ok()
    );
    worker.join().unwrap();
}

#[test]
fn separate_lossless_audio_resources_stay_in_the_exact_capability_and_filename_grammar() {
    for name in [
        "audio.m3u8",
        "audio-init.mp4",
        "audio-segment-0.m4s",
        "audio-segment-18446744073709551615.m4s",
    ] {
        let request = format!("GET /cap/{name} HTTP/1.1\r\n\r\n");
        assert_eq!(admitted(&request, "cap"), Some((name, "GET")));
        assert!(admitted(&request, "other").is_none());
    }
    for name in [
        "audio-segment-.m4s",
        "audio-segment-../0.m4s",
        "audio-segment-%30.m4s",
        "audio-init.mp4?x",
        "audio-audio-segment-0.m4s",
    ] {
        assert!(admitted(&format!("GET /cap/{name} HTTP/1.1\r\n\r\n"), "cap").is_none());
    }
}

#[test]
fn airplay_initialization_epochs_remain_capability_scoped_and_count_as_initializations() {
    for name in ["init-1.mp4", "init-123.mp4"] {
        assert_eq!(
            admitted(&format!("GET /secret/{name} HTTP/1.1\r\n\r\n"), "secret"),
            Some((name, "GET"))
        );
        let mut report = DeliveryReport::default();
        report.resource_mut(name).requested += 1;
        assert_eq!(report.init.requested, 1);
        assert_eq!(report.fragments.requested, 0);
    }
    for name in [
        "init-.mp4",
        "init-../2.mp4",
        "init-2.mp4?x=1",
        "audio-init-1.mp4",
        "init-9999999999999999999999999999999999.mp4",
    ] {
        assert!(admitted(&format!("GET /secret/{name} HTTP/1.1\r\n\r\n"), "secret").is_none());
    }
}
