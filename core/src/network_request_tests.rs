use super::*;
use std::sync::atomic::Ordering;

#[test]
fn busy_retries_retire_for_json_artwork_spectra_and_policy_admission() {
    for status in [409, 429, 503] {
        for operation in [
            "json",
            "trophies",
            "export-plan",
            "missing",
            "artwork",
            "spectrum",
            "booklet",
            "parental",
            "download",
            "output",
            "retained",
            "image-policy",
        ] {
            let fixture = super::test_support::busy(status);
            let current = || {
                if fixture.current.load(Ordering::SeqCst) {
                    Ok(())
                } else {
                    Err("fixture request retired".to_owned())
                }
            };
            let result = match operation {
                "missing" => fixture
                    .client
                    .request_admitted(
                        "PUT",
                        "/api/me/v1/missing",
                        &[],
                        Some(&json!({"release_group":"12345678-1234-1234-1234-123456789abc","set_aside":true})),
                        current,
                    )
                    .map(|_| ()),
                "export-plan" => fixture
                    .client
                    .request_admitted(
                        "POST",
                        "/api/me/v1/exports/plan",
                        &[],
                        Some(&json!({"references":["track:fixture"],"omit_hidden":true})),
                        current,
                    )
                    .map(|_| ()),
                "trophies" => fixture
                    .client
                    .request_admitted(
                        "POST",
                        "/api/me/v1/achievements",
                        &[],
                        Some(&json!({})),
                        current,
                    )
                    .map(|_| ()),
                "json" => fixture
                    .client
                    .request_admitted(
                        "GET",
                        "/api/me/v1/annotation",
                        &[("ref", "track:fixture")],
                        None,
                        current,
                    )
                    .map(|_| ()),
                "artwork" => fixture
                    .client
                    .artwork_admitted("release:fixture", "cover", current)
                    .map(|_| ()),
                "spectrum" => fixture
                    .client
                    .spectrum_download_admitted("track:fixture", current)
                    .map(|_| ()),
                "booklet" => fixture
                    .client
                    .booklet_admitted("release:fixture", "1234567890abcdef", current)
                    .map(|_| ()),
                "parental" => fixture.client.parental_status_admitted(current).map(|_| ()),
                "download" => fixture
                    .client
                    .require_unrestricted_download_admitted(current),
                "output" => fixture.client.require_unrestricted_output_admitted(current),
                "retained" => fixture.client.admit_snapshot_admitted(&json!({}), current),
                "image-policy" => fixture
                    .client
                    .admit_artwork_snapshot_admitted(&json!({}), current),
                _ => unreachable!(),
            };
            fixture.stop.send(()).unwrap();
            let paths = fixture.worker.join().unwrap();
            assert_eq!(
                result.unwrap_err(),
                "fixture request retired",
                "{operation}/{status}"
            );
            assert_eq!(
                paths.len(),
                1,
                "retired {operation}/{status} retried: {paths:?}"
            );
        }
    }
}

#[test]
fn retired_admission_refuses_dispatch_even_for_cached_or_unrestricted_policies() {
    let fixture = super::test_support::busy(503);
    let current = || Err("fixture retired before dispatch".to_owned());
    assert!(
        fixture
            .client
            .request_admitted("GET", "/api/v1/status", &[], None, current)
            .is_err()
    );
    assert!(
        fixture
            .client
            .artwork_admitted("artist:fixture", "logo", current)
            .is_err()
    );
    assert!(
        fixture
            .client
            .spectrum_download_admitted("track:fixture", current)
            .is_err()
    );
    assert!(
        fixture
            .client
            .admit_artwork_snapshot_admitted(&json!({}), current)
            .is_err()
    );
    assert!(
        fixture
            .client
            .booklet_admitted("release:fixture", "1234567890abcdef", current)
            .is_err()
    );
    let mut admin = fixture.client.clone();
    admin.account["role"] = json!("admin");
    assert!(admin.parental_status_admitted(current).is_err());
    assert!(
        admin
            .require_unrestricted_download_admitted(current)
            .is_err()
    );
    assert!(admin.require_unrestricted_output_admitted(current).is_err());
    assert!(admin.admit_snapshot_admitted(&json!({}), current).is_err());
    fixture.stop.send(()).unwrap();
    assert!(fixture.worker.join().unwrap().is_empty());
}

#[test]
fn idempotent_requests_wait_through_capacity_refusals() {
    for (method, path, payload, busy_status) in [
        ("POST", "/api/me/v1/achievements", json!({}), 503),
        (
            "POST",
            "/api/me/v1/exports/plan",
            json!({"references":["track:fixture"],"omit_hidden":true}),
            409,
        ),
        (
            "PUT",
            "/api/me/v1/missing",
            json!({"release_group":"12345678-1234-1234-1234-123456789abc","set_aside":true}),
            409,
        ),
        (
            "PUT",
            "/api/me/v1/missing",
            json!({"release_group":"12345678-1234-1234-1234-123456789abc","set_aside":false}),
            503,
        ),
    ] {
        let expected_body = payload.to_string();
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let mut client = super::test_support::busy(503);
        client.stop.send(()).unwrap();
        client.worker.join().unwrap();
        client.client.server = format!("http://{}", listener.local_addr().unwrap());
        listener.set_nonblocking(true).unwrap();
        let worker = std::thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(4);
            let mut count = 0;
            while Instant::now() < deadline {
                let (mut stream, _) = match listener.accept() {
                    Ok(v) => v,
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(2));
                        continue;
                    }
                    Err(e) => panic!("{e}"),
                };
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(1)))
                    .unwrap();
                let mut header = Vec::new();
                while !header.ends_with(b"\r\n\r\n") {
                    let mut byte = [0];
                    stream.read_exact(&mut byte).unwrap();
                    header.push(byte[0]);
                    assert!(header.len() < 8192);
                }
                let header = String::from_utf8(header).unwrap();
                assert!(header.starts_with(&format!("{method} {path} ")));
                let mut body = vec![0; expected_body.len()];
                stream.read_exact(&mut body).unwrap();
                assert_eq!(body, expected_body.as_bytes());
                count += 1;
                let (status, body) = if count < 3 {
                    (busy_status, r#"{"error":{"code":"store_busy"}}"#)
                } else {
                    (200, r#"{"items":[],"total":0,"unlocked":0}"#)
                };
                write!(
                stream,
                "HTTP/1.1 {status} Reply\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
                if count == 3 {
                    return count;
                }
            }
            count
        });
        let result = client.client.request(method, path, &[], Some(&payload));
        let count = worker.join().unwrap();
        assert!(result.is_ok(), "{result:?}");
        assert_eq!(count, 3);
    }
}
const SCAN_PATH: &str = "/api/admin/v1/scan";
const REQUEST_LIMIT: &str = r#"{"error":{"code":"request_limit"}}"#;

#[test]
fn asynchronous_scan_retries_when_aede_refuses_admission() {
    let fixture = super::test_support::busy_with_body(503, REQUEST_LIMIT);
    let result = fixture
        .client
        .request("POST", SCAN_PATH, &[], Some(&json!({"full": true})));
    fixture.stop.send(()).unwrap();
    let paths = fixture.worker.join().unwrap();
    assert!(result.is_ok(), "{result:?}");
    assert_eq!(paths, [SCAN_PATH, SCAN_PATH]);
}

#[test]
fn scan_does_not_retry_other_errors_or_bodyless_requests() {
    for (status, error, body) in [
        (
            503,
            r#"{"error":{"code":"request_timeout"}}"#,
            Some(json!({})),
        ),
        (503, r#"{"error":{"code":"task_limit"}}"#, Some(json!({}))),
        (503, "", Some(json!({}))),
        (429, REQUEST_LIMIT, Some(json!({}))),
        (503, REQUEST_LIMIT, None),
    ] {
        let fixture = super::test_support::busy_with_body(status, error);
        let result = fixture
            .client
            .request("POST", SCAN_PATH, &[], body.as_ref());
        fixture.stop.send(()).unwrap();
        assert!(result.is_err(), "{status} {error}");
        assert_eq!(
            fixture.worker.join().unwrap(),
            [SCAN_PATH],
            "{status} {error}"
        );
    }
}

#[test]
fn scan_admission_retry_stops_when_its_owner_retires() {
    let fixture = super::test_support::busy_with_body(503, REQUEST_LIMIT);
    let result = fixture
        .client
        .request_admitted("POST", SCAN_PATH, &[], Some(&json!({})), || {
            if fixture.current.load(Ordering::SeqCst) {
                Ok(())
            } else {
                Err("fixture request retired".to_owned())
            }
        });
    fixture.stop.send(()).unwrap();
    assert_eq!(result.unwrap_err(), "fixture request retired");
    assert_eq!(fixture.worker.join().unwrap(), [SCAN_PATH]);
}

#[test]
fn unlisted_mutations_are_not_replayed() {
    for (path, body) in [
        ("/api/me/v1/achievements", json!({"advanced_search":true})),
        ("/api/me/v1/listen-later", json!({})),
        (
            "/api/admin/v1/file-tags/write",
            json!({"confirmed":true,"changes":[]}),
        ),
    ] {
        let fixture = super::test_support::busy(503);
        assert!(
            fixture
                .client
                .request_admitted("POST", path, &[], Some(&body), || Ok(()))
                .is_err()
        );
        fixture.stop.send(()).unwrap();
        assert_eq!(fixture.worker.join().unwrap().len(), 1);
    }
}

#[test]
fn large_analysis_check_and_network_dsp_payloads_keep_endpoint_specific_limits() {
    use std::io::{Read, Write};
    let report = json!({"files": [{"path": "album/track.flac", "events": "x".repeat(64 * 1024)}]})
        .to_string();
    let skips: Vec<_> = (0..200)
        .map(|i| format!("/library/{}/{i}.flac", "album".repeat(20)))
        .collect();
    for (path, body) in [
        ("/api/admin/v1/analysis/import", json!({"report": report})),
        (
            "/api/admin/v1/file-tags/read",
            json!({"references":skips.iter().map(|path|format!("track:{path}")).collect::<Vec<_>>()}),
        ),
        (
            "/api/admin/v1/file-tags/write",
            json!({"confirmed":true,"changes":(0..8).map(|i|json!({"reference":format!("track:/library/{i}.flac"),"revision":"a".repeat(64),"fields":{"comment":["x".repeat(16*1024)]}})).collect::<Vec<_>>()}),
        ),
        (
            "/api/admin/v1/network-audio/play",
            json!({"processing":"dsp", "dsp":{"fir": "x".repeat(64 * 1024)}}),
        ),
        (
            "/api/admin/v1/check",
            json!({"release":"release:example", "skip_files":skips}),
        ),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        assert!(body.to_string().len() > 16 * 1024);
        assert_eq!(
            client
                .request("POST", "/api/admin/v1/fetch", &[], Some(&body))
                .unwrap_err(),
            "Requête trop grande."
        );
        let expected = body.clone();
        listener.set_nonblocking(true).unwrap();
        let worker = std::thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(3);
            let (mut stream, _) = loop {
                match listener.accept() {
                    Ok(value) => break value,
                    Err(error)
                        if error.kind() == std::io::ErrorKind::WouldBlock
                            && Instant::now() < deadline =>
                    {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Err(error) => panic!("missing upload: {error}"),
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
            let header = String::from_utf8(header).unwrap();
            assert!(header.starts_with(&format!("POST {path} ")));
            let length = header
                .lines()
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("content-length: ")
                        .map(str::to_owned)
                })
                .unwrap()
                .parse::<usize>()
                .unwrap();
            assert_eq!(length, expected.to_string().len());
            let mut bytes = vec![0; length];
            stream.read_exact(&mut bytes).unwrap();
            assert_eq!(serde_json::from_slice::<Value>(&bytes).unwrap(), expected);
            write!(stream, "HTTP/1.1 200 OK\r\nContent-Length: 13\r\nConnection: close\r\n\r\n{{\"matched\":1}}").unwrap();
        });
        let result = client.request("POST", path, &[], Some(&body));
        let received = worker.join();
        assert_eq!(result.unwrap(), json!({"matched":1}));
        received.unwrap();
    }
}

#[test]
fn refused_missing_decisions_are_not_replayed() {
    let fixture = super::test_support::busy(403);
    let result = fixture.client.request(
        "PUT",
        "/api/me/v1/missing",
        &[],
        Some(&json!({"release_group":"12345678-1234-1234-1234-123456789abc","set_aside":true})),
    );
    assert!(result.is_err());
    fixture.stop.send(()).unwrap();
    assert_eq!(fixture.worker.join().unwrap().len(), 1);
}

#[test]
fn delete_requests_transmit_confirmations_and_keep_bodyless_operations_empty() {
    use std::io::{Read, Write};
    for (path, payload) in [
        (
            "/api/admin/v1/accounts/listener",
            Some(json!({"expected_owner":"listener-owner"})),
        ),
        ("/api/me/v1/history", Some(json!({"confirm":true}))),
        (
            "/api/admin/v1/accounts/listener/sessions",
            Some(json!({"expected_owner":"listener-owner"})),
        ),
        ("/api/admin/v1/accounts/listener/sessions", None),
        ("/api/auth/v1/session", None),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let expected = payload.as_ref().map(Value::to_string).unwrap_or_default();
        let worker = std::thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(3);
            let mut stream = loop {
                match listener.accept() {
                    Ok((stream, _)) => break stream,
                    Err(error)
                        if error.kind() == std::io::ErrorKind::WouldBlock
                            && Instant::now() < deadline =>
                    {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Err(error) => panic!("missing delete request: {error}"),
                }
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            stream
                .set_write_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                assert!(header.len() < 8192);
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                header.push(byte[0]);
            }
            let header = String::from_utf8(header).unwrap();
            assert!(header.starts_with(&format!("DELETE {path} HTTP/1.1")));
            assert!(
                header
                    .to_ascii_lowercase()
                    .contains("authorization: bearer fictional")
            );
            let length = header
                .lines()
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("content-length:")
                        .map(|v| v.trim().parse::<usize>().unwrap())
                })
                .unwrap_or(0);
            assert!(length <= 1024);
            let mut body = vec![0; length];
            stream.read_exact(&mut body).unwrap();
            let valid = body == expected.as_bytes()
                && (expected.is_empty()
                    || header
                        .to_ascii_lowercase()
                        .contains("content-type: application/json"));
            if valid {
                write!(
                    stream,
                    "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n"
                )
                .unwrap();
            } else {
                let error = r#"{"error":{"code":"invalid_body"}}"#;
                write!(stream, "HTTP/1.1 400 Bad Request\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{error}", error.len()).unwrap();
            }
            body
        });
        let result = client.request("DELETE", path, &[], payload.as_ref());
        let received = worker.join().unwrap();
        assert!(result.is_ok(), "{path}: {result:?}; received {received:?}");
    }
}

#[test]
fn network_dsp_requests_keep_the_shared_profile_and_selection_budget() {
    let client = crate::network::test_support::client("http://127.0.0.1:1".into());
    let body = json!({"dsp": "x".repeat(aede_audio::playback::MAX_PROFILE_BYTES + 1024 * 1024)});
    assert_eq!(
        client
            .request("POST", "/api/admin/v1/network-audio/play", &[], Some(&body))
            .unwrap_err(),
        "Requête trop grande."
    );
}
