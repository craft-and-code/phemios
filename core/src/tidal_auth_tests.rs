use super::*;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;

#[test]
fn browser_login_only_requests_profile_read_and_uses_the_registered_loopback() {
    let login = Login::new("client-fixture_1".into()).unwrap();
    let url = login.authorization_url().unwrap();
    let params: std::collections::BTreeMap<_, _> = url.query_pairs().collect();
    assert_eq!(url.host_str(), Some("login.tidal.com"));
    assert_eq!(url.path(), "/authorize");
    assert_eq!(params.len(), 7);
    assert_eq!(params["response_type"], "code");
    assert_eq!(params["client_id"], "client-fixture_1");
    assert_eq!(params["redirect_uri"], REDIRECT);
    assert_eq!(params["scope"], "user.read");
    assert_eq!(params["code_challenge_method"], "S256");
    assert_eq!(params["code_challenge"], challenge(&login.verifier));
    assert_eq!(params["state"].len(), 43);
    assert_ne!(params["state"], login.verifier);
    assert_ne!(params["state"], Login::new("client".into()).unwrap().state);
    assert_eq!(
        challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
    for client_id in ["", "a&scope=playback", "app\nid", "étude", &"x".repeat(129)] {
        assert!(Login::new(client_id.into()).is_err());
    }
}

#[test]
fn collection_authorization_requests_only_collection_and_catalogue_read_scopes() {
    let mut login = Login::new("fixture".into()).unwrap();
    login.scope = collection::SCOPES;
    let url = login.authorization_url().unwrap();
    let scope = url.query_pairs().find(|(key, _)| key == "scope").unwrap().1;
    assert_eq!(
        scope,
        "user.read collection.read search.read recommendations.read entitlements.read"
    );
}

#[test]
fn loopback_ignores_unrelated_requests_then_releases_the_listener_after_callback() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    listener.set_nonblocking(true).unwrap();
    let worker = std::thread::spawn(move || ConnectionTest::wait(listener, "expected", || false));

    for (state, status) in [("old", "400"), ("expected", "200")] {
        let mut browser = TcpStream::connect(addr).unwrap();
        browser
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        write!(
            browser,
            "GET {PATH}?code=sensitive-fixture&state={state} HTTP/1.1\r\nHost: {LOOPBACK}\r\n\r\n"
        )
        .unwrap();
        let mut response = String::new();
        browser.read_to_string(&mut response).unwrap();
        assert!(response.starts_with(&format!("HTTP/1.1 {status}")));
        assert!(response.contains("Cache-Control: no-store"));
        assert!(!response.contains("sensitive-fixture"));
    }
    assert_eq!(worker.join().unwrap().unwrap(), "sensitive-fixture");
    assert!(TcpStream::connect(addr).is_err());
}

#[test]
fn cancellation_releases_the_listener_without_waiting_for_a_browser() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    listener.set_nonblocking(true).unwrap();
    assert_eq!(
        ConnectionTest::wait(listener, "expected", || true),
        Err(CANCELLED.into())
    );
    assert!(TcpStream::connect(addr).is_err());
}

#[test]
fn token_exchange_posts_only_the_documented_fields_and_accepts_real_profile_grants() {
    let mut login = Login::new("fictional".into()).unwrap();
    for (status, body, scopes, expected) in [
        (
            "200 OK",
            r#"{"token_type":"Bearer","access_token":"fictional.token","expires_in":86400,"scope":"user.read"}"#,
            SCOPE,
            Ok(()),
        ),
        (
            "200 OK",
            r#"{"token_type":"Bearer","access_token":"fictional.token","expires_in":86400,"scope":"playback"}"#,
            SCOPE,
            Err("profil"),
        ),
        (
            "200 OK",
            r#"{"refresh_token":"sensitive-raw-provider-text"}"#,
            SCOPE,
            Err("Réponse de connexion TIDAL invalide."),
        ),
        (
            "400 Bad Request",
            r#"{"error":"sensitive-raw-provider-text"}"#,
            SCOPE,
            Err("TIDAL a refusé l’échange d’autorisation."),
        ),
        (
            "200 OK",
            r#"{"token_type":"Bearer","access_token":"fictional.token","expires_in":3600,"scope":"user.read collection.read search.read"}"#,
            collection::SCOPES,
            Err("recommendations.read"),
        ),
        (
            "200 OK",
            r#"{"token_type":"Bearer","access_token":"fictional.token","expires_in":3600,"scope":"recommendations.read collection.read user.read"}"#,
            collection::SCOPES,
            Err("search.read"),
        ),
        (
            "200 OK",
            r#"{"token_type":"Bearer","access_token":"fictional.token","expires_in":3600}"#,
            collection::SCOPES,
            Ok(()),
        ),
    ] {
        login.scope = scopes;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let peer = std::thread::spawn(move || {
            let mut tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut request = BufReader::new(&mut tcp);
            let mut line = String::new();
            request.read_line(&mut line).unwrap();
            assert_eq!(line, "POST /token HTTP/1.1\r\n");
            let mut length = 0;
            loop {
                line.clear();
                assert_ne!(request.read_line(&mut line).unwrap(), 0);
                if line == "\r\n" {
                    break;
                }
                assert!(!line.to_ascii_lowercase().starts_with("authorization:"));
                if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = value.trim().parse().unwrap();
                }
            }
            let mut request_body = vec![0; length];
            request.read_exact(&mut request_body).unwrap();
            write!(
                tcp,
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            request_body
        });
        let result = login.exchange(&token_agent(), &format!("http://{addr}/token"), "one+time");
        match expected {
            Ok(()) => result.unwrap(),
            Err(expected_detail) => {
                let message = result.unwrap_err();
                assert!(message.contains(expected_detail), "{message}");
                assert!(!message.contains("sensitive-raw-provider-text"));
            }
        }
        let request_body = peer.join().unwrap();
        let fields: std::collections::BTreeMap<_, _> =
            url::form_urlencoded::parse(&request_body).collect();
        assert_eq!(fields.len(), 5);
        assert_eq!(fields["grant_type"], "authorization_code");
        assert_eq!(fields["client_id"], "fictional");
        assert_eq!(fields["redirect_uri"], REDIRECT);
        assert_eq!(fields["code_verifier"], login.verifier);
        assert_eq!(fields["code"], "one+time");
    }
}

#[test]
fn client_id_config_accepts_only_the_public_assignment_and_never_shell_input() {
    assert_eq!(
        client_id_from_config("# User file\n PHEMIOS_TIDAL_CLIENT_ID=fixture.12\n"),
        Some("fixture.12"),
    );
    assert_eq!(
        client_id_from_config("export PHEMIOS_TIDAL_CLIENT_ID='fixture-12'\r\n"),
        Some("fixture-12"),
    );
    for invalid in [
        "PHEMIOS_TIDAL_CLIENT_ID=CLIENT_ID",
        "PHEMIOS_TIDAL_CLIENT_ID=$(echo fixture)",
        "PHEMIOS_TIDAL_CLIENT_ID=fixture\nTIDAL_CLIENT_SECRET=fixture",
        "PHEMIOS_TIDAL_CLIENT_ID=fixture\nPHEMIOS_TIDAL_CLIENT_ID=another",
        "PHEMIOS_TIDAL_CLIENT_ID='fixture\"",
        "TIDAL_CLIENT_SECRET=fixture",
    ] {
        assert_eq!(client_id_from_config(invalid), None, "{invalid}");
    }
}
