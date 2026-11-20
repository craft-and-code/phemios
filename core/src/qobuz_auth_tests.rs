use super::*;
use std::io::{BufRead, BufReader, Write};

#[test]
fn public_login_url_only_contains_the_app_id_and_a_unique_loopback_callback() {
    let (url, path) = authorization("111222333").unwrap();
    assert_eq!(url.origin().ascii_serialization(), "https://www.qobuz.com");
    assert_eq!(url.path(), "/signin/oauth");
    let query: Vec<_> = url.query_pairs().collect();
    assert_eq!(query.len(), 2);
    assert_eq!(query[0].0, "ext_app_id");
    assert_eq!(query[0].1, "111222333");
    assert_eq!(query[1].0, "redirect_url");
    assert_eq!(query[1].1, format!("http://{LOOPBACK}{path}"));
    assert_ne!(authorization("111222333").unwrap().1, path);
}

#[test]
fn callback_requires_its_own_path_authority_and_exactly_one_authorization_code() {
    let path = "/oauth/qobuz/callback/unique";
    let request = |method: &str, target: &str, host: &str| {
        format!("{method} {target} HTTP/1.1\r\nHost: {host}\r\n\r\n")
    };
    for name in ["code", "code_autorisation"] {
        let good = request("GET", &format!("{path}?{name}=abc%2Bdef"), LOOPBACK);
        assert_eq!(callback(good.as_bytes(), path), Some(Ok("abc+def".into())));
    }
    for (method, target, host) in [
        ("GET", "/oauth/qobuz/callback/stale?code=x", LOOPBACK),
        ("POST", &format!("{path}?code=x"), LOOPBACK),
        ("GET", &format!("{path}?code=x"), "example.org"),
        (
            "GET",
            &format!("{path}?code=x"),
            "127.0.0.1:18476\r\nHost: example.org",
        ),
        (
            "GET",
            &format!("{path}?code=x&code_autorisation=y"),
            LOOPBACK,
        ),
        ("GET", &format!("{path}?code=x&error=denied"), LOOPBACK),
        ("GET", &format!("{path}?token=from-browser"), LOOPBACK),
        ("GET", &format!("{path}?code=%0A"), LOOPBACK),
    ] {
        assert!(callback(request(method, target, host).as_bytes(), path).is_none());
    }
    let denial = request("GET", &format!("{path}?error=private-details"), LOOPBACK);
    assert_eq!(callback(denial.as_bytes(), path), Some(Err(DENIED.into())));
}

#[test]
fn only_valid_app_ids_and_native_authorization_keys_start_the_flow() {
    assert!(valid_app_id("111222333"));
    assert!(valid_private_key("test-auth-key+/="));
    assert!(!valid_app_id("a/b"));
    for input in ["", " a", "a\r\n"] {
        assert!(!valid_app_id(input));
        assert!(!valid_private_key(input));
    }
    assert!(
        connect("111222333", "test-auth-key", || true)
            .err()
            .is_some_and(|e| e == CANCELLED)
    );
}

#[test]
fn only_an_identified_native_grant_survives_the_keychain_roundtrip() {
    for user in ["42", r#""42""#] {
        let session = QobuzSession::from_grant(
            "111222333",
            format!(r#"{{"token":"test-token","user_id":{user}}}"#).as_bytes(),
        )
        .unwrap();
        let restored = QobuzSession::open(&session.private_bytes().unwrap()).unwrap();
        assert_eq!(restored.0.user_id, 42);
        assert_eq!(restored.0.token, "test-token");
    }
    let escaped = QobuzSession::from_grant("123", br#"{"user_id":1, "token":"a\"b"}"#).unwrap();
    let restored = QobuzSession::open(&escaped.private_bytes().unwrap()).unwrap();
    assert_eq!(restored.0.token, escaped.0.token);
    for content in [
        r#"{"token":"x","user_id":"unidentified"}"#,
        r#"{"user_auth_token":"x","user_id":42}"#,
        r#"{"token":"x","user_id":0}"#,
        r#"{"token":"x","token":"y","user_id":42}"#,
        r#"{"token":"a b","user_id":42}"#,
        r#"{"token":"","user_id":42}"#,
    ] {
        assert!(QobuzSession::from_grant("111222333", content.as_bytes()).is_err());
    }
    assert!(QobuzSession::open(br#"{"user_id":42,"token":"token","app_id":"\n"}"#).is_err());
    assert!(QobuzSession::open(&vec![b'x'; 32769]).is_err());
}

fn reply(status: &str, extra: &str, body: &str) -> (String, std::thread::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let endpoint = format!(
        "http://{}/api.json/0.2/oauth/callback",
        listener.local_addr().unwrap()
    );
    let response = format!(
        "HTTP/1.1 {status}\r\n{extra}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    (
        endpoint,
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut headers = String::new();
            for line in BufReader::new(&stream).lines() {
                let line = line.unwrap();
                if line.is_empty() {
                    break;
                }
                headers.push_str(&line);
                headers.push('\n');
            }
            stream.write_all(response.as_bytes()).unwrap();
            headers
        }),
    )
}

#[test]
fn documented_exchange_encodes_parameters_and_accepts_only_a_verified_grant() {
    let (endpoint, server) = reply("200 OK", "", r#"{"token":"test-token","user_id":42}"#);
    let session = exchange(&endpoint, "111222333", "test-auth-key", "code+value").unwrap();
    let request = server.join().unwrap();
    assert!(request.starts_with(
        "GET /api.json/0.2/oauth/callback?code=code%2Bvalue&private_key=test-auth-key HTTP/1.1\n"
    ));
    assert!(
        request
            .to_ascii_lowercase()
            .contains("x-app-id: 111222333\n")
    );
    assert_eq!(session.0.user_id, 42);
    let bytes = session.private_bytes().unwrap();
    assert!(!String::from_utf8(bytes).unwrap().contains("test-auth-key"));
}

#[test]
fn failures_never_forward_codes_keys_or_provider_diagnostics() {
    for (status, extra) in [
        ("401 Unauthorized", ""),
        ("429 Too Many Requests", ""),
        ("302 Found", "Location: http://127.0.0.1:9/leak\r\n"),
        ("503 Unavailable", ""),
        ("200 OK", ""),
    ] {
        let (endpoint, server) = reply(status, extra, "provider-secret");
        let error = exchange(&endpoint, "111222333", "test-auth-key", "private-code")
            .err()
            .unwrap();
        server.join().unwrap();
        for private in [
            "provider-secret",
            "private-code",
            "test-auth-key",
            "127.0.0.1",
        ] {
            assert!(!error.contains(private));
        }
    }
}
