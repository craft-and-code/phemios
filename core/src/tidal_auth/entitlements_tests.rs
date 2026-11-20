use super::*;
use serde_json::json;
use std::{
    io::{BufRead, BufReader, Write},
    net::TcpListener,
};
const USER: &str =
    r#"{"data":{"id":"782","type":"users","attributes":{"email":"private@example.invalid"}}}"#;
const GRANT: &str = r#"{"data":{"id":"782","type":"userEntitlements","attributes":{"entitlements":["MUSIC","DJ","FUTURE_FEATURE"]}}}"#;

#[test]
fn only_the_fixed_self_then_the_matching_private_resource_are_read() {
    let session = CollectionSession::from_grant(
        "fixture".into(),
        &json!({
            "access_token":"fictional", "refresh_token":"fictional-refresh", "expires_in":500
        }),
        None,
    )
    .unwrap();
    let agent = token_agent();
    let unused = Url::parse("http://127.0.0.1:1/").unwrap();
    assert_eq!(
        session.read_entitlements(&agent, &unused).unwrap(),
        Some(Entitlements::ConsentRequired)
    );
    let session = session.enable_catalogue(&json!({}));
    for (status, body, expected) in [
        (
            "200 OK",
            GRANT,
            Ok(Some(Entitlements::Reported {
                music: true,
                dj: true,
            })),
        ),
        ("401 Unauthorized", "", Ok(None)),
        ("403 Forbidden", "", Ok(Some(Entitlements::Unavailable))),
        ("404 Not Found", "", Ok(Some(Entitlements::Unavailable))),
        ("410 Gone", "", Ok(Some(Entitlements::Unavailable))),
        (
            "429 Too Many Requests",
            "secret",
            Err("Limite TIDAL atteinte. Réessayez dans quelques instants.".into()),
        ),
        ("302 Found", "secret", Err(UNREACHABLE.into())),
    ] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = Url::parse(&format!("http://{}/v2/", listener.local_addr().unwrap())).unwrap();
        let peer = std::thread::spawn(move || {
            for (path, status, body) in [
                ("/v2/users/me", "200 OK", USER),
                ("/v2/userEntitlements/782", status, body),
            ] {
                let mut tcp = listener.accept().unwrap().0;
                tcp.set_read_timeout(Some(std::time::Duration::from_secs(3)))
                    .unwrap();
                let mut reader = BufReader::new(&tcp);
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                assert_eq!(line, format!("GET {path} HTTP/1.1\r\n"));
                let mut bearer = false;
                loop {
                    line.clear();
                    assert_ne!(reader.read_line(&mut line).unwrap(), 0);
                    if line == "\r\n" {
                        break;
                    }
                    bearer |= line.eq_ignore_ascii_case("authorization: bearer fictional\r\n");
                }
                assert!(bearer);
                write!(
                    tcp,
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        assert_eq!(session.read_entitlements(&agent, &base), expected);
        peer.join().unwrap();
    }
}

#[test]
fn an_empty_list_is_a_report_while_missing_private_or_malformed_data_is_unknown() {
    let mut doc: Value = serde_json::from_str(GRANT).unwrap();
    doc["data"]["attributes"]["entitlements"] = json!([]);
    assert_eq!(
        project(&doc, "782").unwrap(),
        Entitlements::Reported {
            music: false,
            dj: false
        }
    );
    assert!(project(&doc, "783").is_err());
    doc["data"]["attributes"]["entitlements"] = json!(["MUSIC", 11]);
    assert!(project(&doc, "782").is_err());
    doc["data"]["attributes"] = json!({});
    assert!(project(&doc, "782").is_err());
}
