use super::super::*;
use std::io::{Read, Write};
pub(super) const NOW: u64 = 1_796_208_000;
pub(super) const TOKEN: &str = "fictional-listenbrainz-token";
pub(super) fn folder() -> std::path::PathBuf {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    std::env::temp_dir().join(format!(
        "phemios-listenbrainz-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    ))
}

pub(super) fn history(ms: u64) -> Value {
    json!({"items":[{"at":NOW+1,"track":"track:/fictional/song.flac","ms_played":ms}],"tracks":[{"track":"track:/fictional/song.flac","title":"A fictional song","artist":"Example musician","album":"Example album","artists":[{"reference":"artist:11111111-2222-3333-4444-555555555555"}]}]})
}
pub(super) fn live() -> Value {
    json!({"id":"local","role":"admin","enabled":true,"parental_enabled":false})
}
pub(super) fn detail() -> Value {
    json!({"duration_ms":300000,"recording":"recording:11111111-2222-3333-4444-555555555555"})
}
pub(super) fn seeded(root: std::path::PathBuf, client: &Client) -> Store {
    let store = Store::new(root).with_secret_storage(crate::secret_storage_test_support::codec());
    let document = Document {
        token: Some(TOKEN.into()),
        username: Some("listener".into()),
        enabled: true,
        since: NOW,
        ..Default::default()
    };
    store.publish(Source::Local, client, &document).unwrap();
    store
}
pub(super) fn provider(
    statuses: Vec<u16>,
    validation: bool,
) -> (String, std::thread::JoinHandle<()>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for status in statuses {
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(6);
            let mut stream = loop {
                if let Ok((stream, _)) = listener.accept() {
                    break stream;
                }
                assert!(
                    std::time::Instant::now() < deadline,
                    "missing ListenBrainz request"
                );
                std::thread::sleep(std::time::Duration::from_millis(2));
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(3)))
                .unwrap();
            let mut headers = Vec::new();
            while !headers.ends_with(b"\r\n\r\n") {
                let mut b = [0];
                stream.read_exact(&mut b).unwrap();
                headers.push(b[0]);
                assert!(headers.len() < 8192);
            }
            let headers = String::from_utf8(headers).unwrap();
            assert!(
                headers
                    .to_ascii_lowercase()
                    .contains(&format!("authorization: token {TOKEN}"))
            );
            assert!(
                headers
                    .to_ascii_lowercase()
                    .contains("user-agent: phemios/")
            );
            let body = if validation {
                assert!(headers.starts_with("GET /1/validate-token HTTP/1.1"));
                json!({"valid":true,"user_name":"listener"})
            } else {
                assert!(headers.starts_with("POST /1/submit-listens HTTP/1.1"));
                let length: usize = headers
                    .lines()
                    .find_map(|line| {
                        line.split_once(':')
                            .filter(|(k, _)| k.eq_ignore_ascii_case("content-length"))
                            .map(|(_, v)| v.trim().parse().unwrap())
                    })
                    .unwrap();
                let mut body = vec![0; length];
                stream.read_exact(&mut body).unwrap();
                let body: Value = serde_json::from_slice(&body).unwrap();
                assert_eq!(body["listen_type"], "import");
                assert_eq!(
                    body["payload"][0]["track_metadata"]["track_name"],
                    "A fictional song"
                );
                assert!(!body.to_string().contains("/fictional/"));
                assert!(!body.to_string().contains(TOKEN));
                json!({"status":"ok"})
            }
            .to_string();
            write!(stream,"HTTP/1.1 {status} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
        }
    });
    (origin, worker)
}
pub(super) fn run(store: &mut Store, client: &Client, change: Change, now: u64) -> Value {
    store
        .execute(
            Source::Local,
            client,
            change,
            now,
            || Ok(()),
            |store, doc| store.publish(Source::Local, client, doc),
        )
        .unwrap()
}

pub(super) fn replies(rows: Vec<(&'static str, Value)>) -> (String, std::thread::JoinHandle<()>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for (path, value) in rows {
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(6);
            let mut stream = loop {
                if let Ok((s, _)) = listener.accept() {
                    break s;
                }
                assert!(
                    std::time::Instant::now() < deadline,
                    "missing Aède request: {path}"
                );
                std::thread::sleep(std::time::Duration::from_millis(2));
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(3)))
                .unwrap();
            let mut bytes = Vec::new();
            while !bytes.ends_with(b"\r\n\r\n") {
                let mut b = [0];
                stream.read_exact(&mut b).unwrap();
                bytes.push(b[0]);
                assert!(bytes.len() < 8192);
            }
            let headers = String::from_utf8(bytes).unwrap();
            let target = headers
                .lines()
                .next()
                .unwrap()
                .split_whitespace()
                .nth(1)
                .unwrap();
            assert!(headers.starts_with("GET "));
            let url = url::Url::parse(&format!("http://localhost{target}")).unwrap();
            assert_eq!(url.path(), path);
            if path == "/api/me/v1/history" {
                assert!(url.query_pairs().any(|(k, v)| k == "limit" && v == "200"));
            }
            if path == "/api/v1/track" {
                assert!(
                    url.query_pairs()
                        .any(|(k, v)| k == "ref" && v == "track:/fictional/song.flac")
                );
            }
            assert!(
                headers
                    .to_ascii_lowercase()
                    .contains("authorization: bearer fictional")
            );
            let body = value.to_string();
            write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
        }
    });
    (origin, worker)
}
