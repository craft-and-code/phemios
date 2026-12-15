use super::*;
use std::io::{BufRead, BufReader};
#[test]
fn relay_accepts_explicit_public_stream_ports_but_refuses_private_or_credential_urls() {
    assert!(media_address("https://radio.example:8443/live.mp3").is_ok());
    assert!(crate::podcast::feed_address("https://radio.example:8443/feed").is_err());
    for url in [
        "http://127.0.0.1/a",
        "http://192.168.1.2/a",
        "https://user:secret@radio.example/live",
        "file:///private/a.mp3",
        "https://radio.example:0/live",
    ] {
        assert!(media_address(url).is_err());
    }
}
#[test]
fn hls_rewrites_segments_variants_initialization_and_keys_through_the_same_admission() {
    let source = "#EXTM3U\n#EXT-X-MAP:URI=\"init.mp4\"\n#EXT-X-KEY:METHOD=AES-128,URI=\"../key\"\nvariant/index.m3u8\nsegment.m4s\n";
    let mut urls = Vec::new();
    let actual = playlist::rewrite(source, "https://radio.example/live/master.m3u8", |url| {
        urls.push(url.to_owned());
        Ok(format!("http://127.0.0.1:1/opaque/{}", urls.len()))
    })
    .unwrap();
    assert_eq!(
        urls,
        [
            "https://radio.example/live/init.mp4",
            "https://radio.example/key",
            "https://radio.example/live/variant/index.m3u8",
            "https://radio.example/live/segment.m4s"
        ]
    );
    assert!(!actual.contains("URI=\"init.mp4\""));
    assert!(actual.contains("URI=\"http://127.0.0.1:1/opaque/1\""));
    assert!(
        playlist::rewrite(
            "#EXTM3U\nhttp://127.0.0.1/private\n",
            "https://radio.example/master.m3u8",
            |url| media_address(url).map(|u| u.to_string())
        )
        .is_err()
    );
}
#[test]
fn opaque_relay_refuses_wrong_hosts_and_unknown_resources_without_opening_network() {
    let relay = MediaProxy::start("https://radio.example/live", || Ok(())).unwrap();
    let url = url::Url::parse(relay.url()).unwrap();
    let host = url.host_str().unwrap();
    let port = url.port().unwrap();
    let authority = format!("{host}:{port}");
    let (capability, _) = url.path().rsplit_once('/').unwrap();
    for (request_host, path, expected_status) in [
        ("malicious.example", url.path().to_owned(), 403),
        (authority.as_str(), "/wrong/0".into(), 403),
        (authority.as_str(), format!("{capability}/1"), 404),
    ] {
        let mut socket = TcpStream::connect((host, port)).unwrap();
        socket
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        let request = format!("GET {path} HTTP/1.1\r\nHost: {request_host}\r\n\r\n");
        socket.write_all(request.as_bytes()).unwrap();
        socket.shutdown(std::net::Shutdown::Write).unwrap();
        // Rejection is established by its HTTP status, independently of TCP teardown.
        let mut status = String::new();
        BufReader::new(socket).read_line(&mut status).unwrap();
        assert!(
            status.ends_with("\r\n") && status.starts_with(&format!("HTTP/1.1 {expected_status} ")),
            "expected HTTP {expected_status} for {request_host}{path}, got {status:?}"
        );
    }
}
#[derive(Debug)]
struct FixtureResolver(std::net::SocketAddr);
impl ureq::unversioned::resolver::Resolver for FixtureResolver {
    fn resolve(
        &self,
        uri: &ureq::http::Uri,
        _: &ureq::config::Config,
        _: ureq::unversioned::transport::NextTimeout,
    ) -> Result<ureq::unversioned::resolver::ResolvedSocketAddrs, ureq::Error> {
        if uri.host() != Some("media.example") {
            return Err(ureq::Error::HostNotFound);
        }
        let mut result = self.empty();
        result.push(self.0);
        Ok(result)
    }
}
fn exchange(body: &'static str, extra: &'static str, range: bool) -> (String, String) {
    let upstream = TcpListener::bind("127.0.0.1:0").unwrap();
    let agent = ureq::Agent::with_parts(
        ureq::Agent::config_builder()
            .proxy(None)
            .timeout_global(Some(Duration::from_secs(3)))
            .build(),
        DefaultConnector::default(),
        FixtureResolver(upstream.local_addr().unwrap()),
    );
    let producer = thread::spawn(move || {
        let (mut stream, _) = upstream.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            stream.read_exact(&mut byte).unwrap();
            request.push(byte[0]);
        }
        write!(
            stream,
            "HTTP/1.1 {} OK\r\nContent-Length: {}\r\n{extra}Connection: close\r\n\r\n{body}",
            if range { 206 } else { 200 },
            body.len()
        )
        .unwrap();
        String::from_utf8(request).unwrap()
    });
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let host = listener.local_addr().unwrap().to_string();
    let shared = Shared {
        host: host.clone(),
        prefix: "/opaque/".into(),
        stop: Arc::new(AtomicBool::new(false)),
        active: AtomicUsize::new(0),
        resources: Mutex::new(VecDeque::new()),
        next: std::sync::atomic::AtomicU64::new(0),
        current: Box::new(|| Ok(())),
        agent,
    };
    shared.register("http://media.example/live").unwrap();
    let relay = thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        http::respond(stream, &shared).unwrap();
    });
    let mut client = TcpStream::connect(&host).unwrap();
    client
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    write!(
        client,
        "GET /opaque/0 HTTP/1.1\r\nHost: {host}\r\n{}\r\n",
        if range { "Range: bytes=2-5\r\n" } else { "" }
    )
    .unwrap();
    let mut response = String::new();
    client.read_to_string(&mut response).unwrap();
    relay.join().unwrap();
    (response, producer.join().unwrap())
}
#[test]
fn relay_streams_exact_range_bytes_without_account_headers_or_executable_documents() {
    let (response, request) = exchange(
        "cdef",
        "Content-Type: audio/wav\r\nContent-Range: bytes 2-5/8\r\n",
        true,
    );
    assert!(response.starts_with("HTTP/1.1 206"));
    assert!(response.ends_with("\r\n\r\ncdef"));
    assert!(response.contains("Access-Control-Allow-Origin: *"));
    assert!(response.contains("Content-Security-Policy: default-src 'none'; sandbox"));
    assert!(response.contains("content-range: bytes 2-5/8"));
    assert!(request.to_lowercase().contains("range: bytes=2-5"));
    assert!(!request.to_lowercase().contains("authorization:"));
    assert!(!request.to_lowercase().contains("cookie:"));
}
#[test]
fn actual_relay_rewrites_the_hls_body_and_does_not_disclose_the_public_origin() {
    let (response, _) = exchange(
        "#EXTM3U\n#EXT-X-MAP:URI=\"init.mp4\"\nsegment.m4s\n",
        "Content-Type: application/vnd.apple.mpegurl\r\n",
        false,
    );
    assert!(response.starts_with("HTTP/1.1 200"));
    let body = response.split_once("\r\n\r\n").unwrap().1;
    assert!(body.contains("/opaque/1\""));
    assert!(body.contains("/opaque/2\n"));
    assert!(!body.contains("media.example"));
    assert!(!body.contains("segment.m4s"));
}
#[test]
fn oversized_manifests_refuse_instead_of_returning_evicted_child_resources() {
    let list = format!(
        "#EXTM3U\n{}",
        (0..4097).map(|n| format!("{n}.ts\n")).collect::<String>()
    );
    assert!(playlist::rewrite(&list, "https://media.example/live", |v| Ok(v.to_string())).is_err());
}
