use super::*;

fn request(method: &str, path: &str, host: &str) -> Vec<u8> {
    format!("{method} {path} HTTP/1.1\r\nHost: {host}\r\n\r\n").into_bytes()
}

#[test]
fn a_callback_must_match_the_provider_state_path_and_loopback_authority() {
    for (method, path, host) in [
        (
            "POST",
            "/oauth/tidal/callback?code=one&state=good",
            LOOPBACK,
        ),
        ("GET", "/favicon.ico?code=one&state=good", LOOPBACK),
        (
            "GET",
            "/oauth/tidal/callback?code=one&state=stale",
            LOOPBACK,
        ),
        (
            "GET",
            "/oauth/tidal/callback?code=one&state=good",
            "example.org",
        ),
        (
            "GET",
            "/oauth/tidal/callback?code=one&code=two&state=good",
            LOOPBACK,
        ),
        (
            "GET",
            "/oauth/tidal/callback?code=one&state=good&state=good",
            LOOPBACK,
        ),
        (
            "GET",
            "/oauth/tidal/callback?code=one&state=good&error=access_denied",
            LOOPBACK,
        ),
    ] {
        assert!(callback(&request(method, path, host), "good").is_none());
    }
    let url = "/oauth/tidal/callback?code=one%2Btime&state=good";
    assert_eq!(
        callback(&request("GET", url, LOOPBACK), "good"),
        Some(Ok("one+time".into()))
    );
    let denial = "/oauth/tidal/callback?error=access_denied&error_description=private&state=good";
    assert_eq!(
        callback(&request("GET", denial, LOOPBACK), "good"),
        Some(Err("Autorisation TIDAL refusée ou annulée.".into()))
    );
}
