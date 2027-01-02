use super::*;
#[test]
fn credentials_only_go_to_explicit_secure_authorities() {
    for address in [
        "http://192.168.1.2:3412",
        "https://user:secret@example.org",
        "https://example.org/api",
        "https://example.org?token=secret",
        "https://example.org/#private",
        "file:///tmp/library",
    ] {
        assert!(server_address(address).is_err(), "{address}");
    }
    for address in [
        "http://127.0.0.1:3412",
        "http://localhost:3412/",
        "http://[::1]:3412",
        "https://music.example.org",
    ] {
        assert!(server_address(address).is_ok(), "{address}");
    }
}
#[test]
fn bridge_requests_cannot_supply_another_url_or_arbitrary_admin_command() {
    assert!(!allowed("GET", "https://example.org/api/v1/album"));
    assert!(!allowed("POST", "/api/admin/v1/execute"));
    assert!(!allowed("PUT", "/api/admin/v1/accounts"));
    assert!(!allowed("GET", "/api/admin/v1/tasks/1/../../accounts"));
    assert!(allowed("POST", "/api/admin/v1/tasks/42/cancel"));
    assert!(allowed("PUT", "/api/me/v1/annotation"));
    assert!(allowed("GET", "/api/me/v1/search"));
    assert!(allowed("GET", "/api/me/v1/global-search"));
    assert!(allowed("GET", "/api/me/v1/presentation/artist-discovery"));
    assert!(!allowed("POST", "/api/me/v1/presentation/artist-discovery"));
    assert!(!allowed("POST", "/api/me/v1/global-search"));
    assert!(!allowed("POST", "/api/me/v1/search"));
}
#[test]
fn server_errors_do_not_echo_secrets_or_untrusted_response_text() {
    assert_eq!(
        failure(401),
        "Session absente ou expirée. Reconnectez-vous."
    );
    assert!(decode(b"not-json").is_err());
    assert_eq!(decode(b"").unwrap(), Value::Null);
}
#[test]
fn contributor_portrait_provider_refusals_do_not_look_like_engine_faults() {
    let detail = json!({"error":{"code":"contributor_portrait_download","message":"private URL"}});
    let message = errors::request_failure(
        502,
        "POST",
        "/api/admin/v1/contributor-portrait",
        false,
        Some(&detail),
    );
    assert!(message.contains("Wikimedia Commons"));
    assert!(!message.contains("private URL"));
}
#[test]
fn transient_artwork_admission_is_retried_before_declaring_a_cover_missing() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for attempt in 0..3 {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                request.push(byte[0]);
                assert!(request.len() < 8192);
            }
            let request = String::from_utf8(request).unwrap();
            assert!(request.starts_with("GET /api/v1/artwork?"));
            let line = request.lines().next().unwrap();
            assert_eq!(line.contains("&size=512"), attempt < 2);
            if attempt == 2 {
                assert!(!line.contains("size="));
            }
            assert!(
                request
                    .to_ascii_lowercase()
                    .contains("authorization: bearer fictional")
            );
            if attempt == 0 {
                stream.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
            } else if attempt == 2 {
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nContent-Type: image/jpeg\r\nConnection: close\r\n\r\n\xff\xd8\xff\xd9\x00").unwrap();
            } else {
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nContent-Type: image/png\r\nConnection: close\r\n\r\n\x89PNG\r\n\x1a\n").unwrap();
            }
        }
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client.artwork("release:fictional", "cover").unwrap(),
        b"\x89PNG\r\n\x1a\n"
    );
    assert_eq!(
        client
            .original_artwork_admitted("release:fictional", "cover", || Ok(()))
            .unwrap(),
        b"\xff\xd8\xff\xd9\x00"
    );
    worker.join().unwrap();
}

#[test]
fn transient_annotation_read_retries_busy_admission() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for attempt in 0..2 {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                request.push(byte[0]);
                assert!(request.len() < 8192);
            }
            let request = String::from_utf8(request).unwrap();
            assert!(request.starts_with("GET /api/me/v1/annotation?"));
            assert!(
                request
                    .to_ascii_lowercase()
                    .contains("authorization: bearer fictional")
            );
            if attempt == 0 {
                stream.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
            } else {
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 19\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"annotation\":null}").unwrap();
            }
        }
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client
            .request(
                "GET",
                "/api/me/v1/annotation",
                &[("ref", "release:fictional")],
                None
            )
            .unwrap(),
        json!({"annotation":null})
    );
    worker.join().unwrap();
}
#[test]
fn busy_playlist_publication_is_never_replayed() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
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
        assert!(header.starts_with("POST /api/me/v1/m3u "));
        let length: usize = header
            .lines()
            .find_map(|line| {
                line.to_ascii_lowercase()
                    .strip_prefix("content-length: ")
                    .map(str::to_owned)
            })
            .unwrap()
            .parse()
            .unwrap();
        let mut body = vec![0; length];
        stream.read_exact(&mut body).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&body).unwrap()["release"],
            "release:fictional"
        );
        stream.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client
            .request(
                "POST",
                "/api/me/v1/m3u",
                &[],
                Some(&json!({"release":"release:fictional","name":"Example"}))
            )
            .unwrap_err(),
        "Aède est occupé. Réessayez dans quelques instants."
    );
    worker.join().unwrap();
}

#[test]
fn statistics_and_diagnosis_are_read_only_narrow_capabilities() {
    assert!(allowed("GET", "/api/v1/stats"));
    assert!(allowed("GET", "/api/v1/presentation/analysis"));
    assert!(!allowed("POST", "/api/v1/presentation/analysis"));
    assert!(!allowed("GET", "/api/v1/presentation/analysis/../private"));
    assert!(allowed("GET", "/api/v1/doctor"));
    assert!(!allowed("POST", "/api/v1/stats"));
    assert!(!allowed("DELETE", "/api/v1/doctor"));
    assert!(!allowed("GET", "/api/v1/stats/../../accounts"));
}

#[test]
fn connection_status_allows_only_reading_the_current_session() {
    assert!(allowed("GET", "/api/auth/v1/session"));
    assert!(!allowed("PUT", "/api/auth/v1/session"));
    assert!(!allowed("GET", "/api/auth/v1/password"));
}

#[test]
fn analysis_report_is_a_read_only_scoped_capability() {
    assert!(allowed("GET", "/api/v1/analysis/report"));
    assert!(!allowed("POST", "/api/v1/analysis/report"));
    assert!(!allowed("GET", "/api/v1/analysis/report/../../private"));
}
#[test]
fn collection_evaluation_selection_and_confirmed_reset_have_narrow_capabilities() {
    assert!(allowed("GET", "/api/v1/presentation/playback"));
    assert!(allowed("GET", "/api/me/v1/presentation/playback"));
    assert!(!allowed("PUT", "/api/me/v1/presentation/playback"));
    assert!(allowed("GET", "/api/me/v1/collection/albums"));
    assert!(allowed("DELETE", "/api/me/v1/history"));
    assert!(!allowed("POST", "/api/me/v1/history"));
    assert!(!allowed("DELETE", "/api/admin/v1/history"));
    assert!(!allowed("PUT", "/api/v1/presentation/playback"));
}

#[test]
fn light_disc_pages_and_capability_reads_remain_read_only() {
    assert!(allowed("GET", "/api/v1/status"));
    assert!(allowed("GET", "/api/v1/presentation/tracks"));
    assert!(!allowed("POST", "/api/v1/presentation/tracks"));
    assert!(allowed("POST", "/api/v1/presentation/biography-links"));
    assert!(!allowed("GET", "/api/v1/presentation/biography-links"));
    assert!(!allowed("PUT", "/api/v1/status"));
}
#[test]
fn old_routes_and_name_collisions_are_distinct_from_missing_entities_or_busy_stores() {
    let route = json!({"error":{"code":"not_found","message":"private credential"}});
    assert!(
        errors::request_failure(
            404,
            "GET",
            "/api/v1/presentation/tracks",
            false,
            Some(&route)
        )
        .contains("redémarrez")
    );
    let missing = json!({"error":{"code":"entity_not_found"}});
    assert!(
        !errors::request_failure(
            404,
            "GET",
            "/api/v1/presentation/tracks",
            false,
            Some(&missing)
        )
        .contains("redémarrez")
    );
    let collision = json!({"error":{"code":"collection_exists"}});
    assert!(
        errors::request_failure(409, "PUT", "/api/me/v1/collection", true, Some(&collision))
            .contains("nom")
    );
    assert!(
        !errors::request_failure(409, "PUT", "/api/me/v1/collection", true, None).contains("nom")
    );
    assert!(
        !errors::request_failure(500, "PUT", "/api/me/v1/collection", true, Some(&route))
            .contains("private credential")
    );
}

#[test]
fn spectrum_exports_request_original_dimensions_and_preserve_response_bytes() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            request.push(byte[0]);
            assert!(request.len() < 8192);
        }
        let request = String::from_utf8(request).unwrap();
        assert!(request.starts_with("GET /api/v1/artwork?"));
        assert!(request.contains("kind=spectrum"));
        assert!(!request.contains("size="));
        stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nContent-Type: image/png\r\nConnection: close\r\n\r\n\x89PNG\r\n\x1a\n").unwrap();
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client.spectrum_download("track:fictional").unwrap(),
        b"\x89PNG\r\n\x1a\n"
    );
    worker.join().unwrap();
}

#[test]
fn unreadable_personal_data_has_actionable_guidance_without_server_text_or_reset_advice() {
    let detail = json!({"error":{"code":"user_unavailable","message":"SECRET /private/user.json"}});
    let message =
        errors::request_failure(500, "GET", "/api/me/v1/preferences", false, Some(&detail));
    assert!(message.contains("données personnelles"));
    assert!(message.contains("version"));
    assert!(!message.contains("SECRET"));
    assert!(!message.contains("user.json"));
    assert!(!message.contains("scan"));
    assert!(!message.contains("réinitial"));
    assert!(
        !errors::request_failure(403, "GET", "/api/me/v1/preferences", false, Some(&detail))
            .contains("version")
    );
}

#[test]
fn settings_routes_do_not_expand_to_arbitrary_admin_paths() {
    assert!(allowed("GET", "/api/v1/roots"));
    assert!(allowed("POST", "/api/admin/v1/scan"));
    assert!(allowed("PATCH", "/api/admin/v1/accounts/listener"));
    assert!(allowed("DELETE", "/api/admin/v1/accounts/listener"));
    assert!(!allowed(
        "DELETE",
        "/api/admin/v1/accounts/listener/unknown"
    ));
    assert!(allowed(
        "DELETE",
        "/api/admin/v1/accounts/listener/sessions"
    ));
    assert!(!allowed(
        "PATCH",
        "/api/admin/v1/accounts/listener/../owner"
    ));
    assert!(!allowed("POST", "/api/admin/v1/shell"));
    assert!(!allowed("GET", "https://other.example/api/v1/roots"));
}

#[test]
fn label_reads_and_private_missing_decisions_have_narrow_methods() {
    assert!(allowed("GET", "/api/v1/labels"));
    assert!(allowed("GET", "/api/v1/label"));
    assert!(allowed("GET", "/api/me/v1/missing"));
    assert!(allowed("PUT", "/api/me/v1/missing"));
    assert!(!allowed("DELETE", "/api/v1/label"));
    assert!(!allowed("POST", "/api/me/v1/missing"));
    assert!(!allowed("GET", "/api/me/v1/missing/../../private"));
}

#[test]
fn missing_cover_selectors_refuse_paths_urls_and_invalid_groups_before_network_access() {
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server: "http://127.0.0.1:1".into(),
        token: "0".repeat(64),
        account: json!({}),
    };
    for (artist, group) in [
        ("release:any", "12345678-1234-1234-1234-123456789abc"),
        ("https://private/", "12345678-1234-1234-1234-123456789abc"),
        ("artist:signal", "../../private"),
        ("artist:signal", "12345678-1234-1234-1234-123456789abg"),
    ] {
        assert_eq!(
            client.missing_cover(artist, group, true).unwrap_err(),
            "Album manquant Aède invalide."
        );
    }
}

#[test]
fn idempotent_reads_retry_temporary_personal_store_contention() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let deadline = std::time::Instant::now() + Duration::from_secs(2);
        let mut count = 0;
        while count < 2 && std::time::Instant::now() < deadline {
            let (mut stream, _) = match listener.accept() {
                Ok(value) => value,
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(5));
                    continue;
                }
                Err(error) => panic!("{error}"),
            };
            // Accepted sockets can inherit O_NONBLOCK on macOS; bound reads explicitly.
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
            assert!(header.starts_with(b"GET /api/v1/status "));
            let (status, body) = if count == 0 {
                ("409 Conflict", r#"{"error":{"code":"store_busy"}}"#)
            } else {
                ("200 OK", r#"{"status":"ok"}"#)
            };
            write!(
                stream,
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            count += 1;
        }
        count
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    let answer = client.request("GET", "/api/v1/status", &[], None);
    let count = worker.join().unwrap();
    assert_eq!(answer.unwrap()["status"], "ok");
    assert_eq!(count, 2);
}

#[test]
fn name_only_collection_edits_have_a_narrow_native_route() {
    assert!(allowed("PATCH", "/api/me/v1/collection"));
    assert!(!allowed("PATCH", "/api/admin/v1/collection"));
    assert!(!allowed("PATCH", "/api/me/v1/collections"));
}
#[test]
fn new_preferences_lyrics_moods_and_waveform_paths_keep_narrow_method_boundaries() {
    assert!(allowed("GET", "/api/me/v1/preferences"));
    assert!(allowed("PATCH", "/api/me/v1/preferences"));
    assert!(!allowed("POST", "/api/me/v1/preferences"));
    assert!(allowed("GET", "/api/v1/waveform"));
    assert!(!allowed("PUT", "/api/v1/waveform"));
    assert!(allowed("GET", "/api/me/v1/moods"));
    assert!(allowed("PUT", "/api/me/v1/moods"));
    assert!(allowed("POST", "/api/admin/v1/lyrics"));
    assert!(!allowed("POST", "/api/me/v1/lyrics"));
    assert!(allowed("POST", "/api/admin/v1/fingerprint"));
    assert!(!allowed("GET", "/api/admin/v1/fingerprint"));
    assert!(!allowed("POST", "/api/admin/v1/fingerprint/extra"));
}

#[test]
fn achievements_bridge_admits_only_owner_read_and_action_routes() {
    assert!(allowed("GET", "/api/me/v1/achievements"));
    assert!(allowed("POST", "/api/me/v1/achievements"));
    assert!(!allowed("PUT", "/api/me/v1/achievements"));
    assert!(!allowed("DELETE", "/api/me/v1/achievements"));
}

#[test]
fn snapshot_rejects_cumulative_artist_and_album_pages_before_caching() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let payload = "x".repeat(15 * 1024 * 1024);
        for request_index in 0..7 {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            stream
                .set_write_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                header.push(byte[0]);
                assert!(header.len() < 8192);
            }
            let (kind, offset, total) = if request_index < 3 {
                ("artists", request_index, 3)
            } else {
                ("albums", request_index - 3, 4)
            };
            let request = String::from_utf8(header).unwrap();
            assert!(request.starts_with(&format!("GET /api/v1/presentation/{kind}?")));
            assert!(request.contains(&format!("offset={offset}")));
            let body = json!({"total":total,"scanned_at":1,"offset":offset,
                "items":[{"ref":format!("{kind}:{offset}"),"metadata":payload}]})
            .to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .unwrap();
            stream.write_all(body.as_bytes()).unwrap();
        }
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({"id":"fixture"}),
    };
    let answer = client.snapshot();
    worker.join().unwrap();
    assert_eq!(
        answer.map(|_| ()).unwrap_err(),
        "Catalogue trop grand pour ce cache."
    );
}

#[test]
fn sqlite_track_snapshot_keeps_only_other_entities() {
    use std::io::{BufRead, BufReader, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for kind in ["artists", "albums", "tracks", "labels"] {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let request = BufReader::new(&mut stream).lines().next().unwrap().unwrap();
            let path = if kind == "labels" {
                "/api/v1/labels".into()
            } else {
                format!("/api/v1/presentation/{kind}")
            };
            assert!(request.starts_with(&format!("GET {path}?")));
            assert!(request.contains("offset=0"));
            let body = if kind == "tracks" {
                json!({"total":1_000_000,"scanned_at":42,"catalog_revision":"7","offset":0,"tracks_on_demand":true,
                    "items":vec![json!({"reference":"track:fixture"}); 200]})
            } else {
                json!({"total":0,"scanned_at":42,"catalog_revision":"7","offset":0,"items":[]})
            }
            .to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({"id":"fixture"}),
    };
    let snapshot = client.snapshot().unwrap();
    worker.join().unwrap();
    assert!(snapshot.get("tracks").is_none());
    assert_eq!(snapshot["tracksOnDemand"], true);
    assert_eq!(snapshot["scannedAt"], 42);
    assert_eq!(snapshot["albums"], json!([]));
}

#[test]
fn snapshot_preserves_complete_same_epoch_projections_and_raw_metadata() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let artist = json!({"ref":"artist:fixture","name":"Échos","tags":{"COMMENT":["quoted \"word\"", "line\nline"]}});
    let album = json!({"ref":"release:fixture","artist":"artist:fixture","year":null});
    let expected_artist = artist.clone();
    let expected_album = album.clone();
    let worker = std::thread::spawn(move || {
        for (path, rows) in [
            ("/api/v1/presentation/artists", vec![artist]),
            ("/api/v1/presentation/albums", vec![album]),
            ("/api/v1/presentation/tracks", vec![]),
            ("/api/v1/labels", vec![]),
        ] {
            let (mut stream, _) = listener.accept().unwrap();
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
            assert!(
                String::from_utf8(header)
                    .unwrap()
                    .starts_with(&format!("GET {path}?"))
            );
            let body =
                json!({"total":rows.len(),"scanned_at":42,"offset":0,"items":rows}).to_string();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server: server.clone(),
        token: "fictional".into(),
        account: json!({"id":"fixture"}),
    };
    let snapshot = client.snapshot().unwrap();
    worker.join().unwrap();
    assert_eq!(
        snapshot,
        json!({"artists":[expected_artist],"albums":[expected_album],"tracks":[],"labels":[],"scannedAt":42,"server":server,"accountId":"fixture"})
    );
}

#[test]
fn library_m3u_files_admit_only_read_only_bounded_opaque_ids() {
    let id = format!("m3u-file-{}", "b".repeat(64));
    assert!(allowed("GET", "/api/me/v1/m3u-files"));
    assert!(allowed("GET", &format!("/api/me/v1/m3u-files/{id}")));
    for method in ["POST", "PUT", "DELETE", "PATCH"] {
        assert!(!allowed(method, "/api/me/v1/m3u-files"));
        assert!(!allowed(method, &format!("/api/me/v1/m3u-files/{id}")));
    }
    for suffix in [
        "../../private",
        "m3u-file-abc",
        "m3u-file-/etc",
        "playlist-abc",
    ] {
        assert!(!allowed("GET", &format!("/api/me/v1/m3u-files/{suffix}")));
    }
}

#[test]
fn folder_playlist_errors_translate_known_codes_without_echoing_server_text() {
    for (status, code) in [
        (404, "m3u_file_not_found"),
        (409, "m3u_files_changed"),
        (413, "m3u_files_too_large"),
        (422, "m3u_text_invalid"),
        (422, "m3u_path_invalid"),
        (503, "m3u_files_timeout"),
        (503, "m3u_file_unavailable"),
    ] {
        let detail =
            serde_json::json!({"error":{"code":code,"message":"SECRET /private/untrusted"}});
        let answer =
            errors::request_failure(status, "GET", "/api/me/v1/m3u-files", false, Some(&detail));
        assert!(answer.contains("M3U"));
        assert!(!answer.contains("SECRET"));
        assert!(!answer.contains("untrusted"));
    }
    let detail = serde_json::json!({"error":{"code":"m3u_text_invalid","message":"SECRET"}});
    assert_eq!(
        errors::request_failure(403, "GET", "/api/me/v1/m3u-files", false, Some(&detail)),
        failure(403)
    );
}

#[test]
fn snapshot_retains_exact_public_label_details_without_private_extensions() {
    let label = json!({"reference":"label:fictional","name":"Fictional","release_count":1});
    let biography = json!({"text":"Attributed prose","url":"https://source.example/label","lang":"en","licence":"CC BY-SA","source":"discogs"});
    let page =
        |rows: Vec<Value>| json!({"items":rows,"offset":0,"total":rows.len(),"scanned_at":42});
    let (authority, worker) = test_support::replies(vec![
        ("/api/v1/presentation/artists", page(vec![])),
        ("/api/v1/presentation/albums", page(vec![])),
        (
            "/api/v1/presentation/tracks",
            page(vec![
                json!({"reference":"track:first","title":"First track","personal_note":"private extension must not enter public cache"}),
            ]),
        ),
        ("/api/v1/labels", page(vec![label.clone()])),
        (
            "/api/v1/label",
            json!({"reference":"label:fictional","name":"Fictional","releases":["release:first"],"logo":true,"biography":biography,"personal_note":"private extension must not enter public cache"}),
        ),
        ("/api/v1/labels", page(vec![label])),
    ]);
    let snapshot = test_support::client(authority).snapshot().unwrap();
    worker.join().unwrap();
    assert_eq!(
        snapshot["labels"],
        json!([{"reference":"label:fictional","name":"Fictional","release_count":1,"releases":["release:first"],"logo":true,"biography":biography}])
    );
    assert!(!snapshot.to_string().contains("private extension"));
}
#[test]
fn snapshot_refuses_label_details_from_a_changed_scan_without_publication() {
    let mut replies = Vec::new();
    for _ in 0..3 {
        let page = |rows: Vec<Value>, epoch: u64| json!({"items":rows,"offset":0,"total":rows.len(),"scanned_at":epoch});
        replies.extend([
            ("/api/v1/presentation/artists", page(vec![], 42)),
            ("/api/v1/presentation/albums", page(vec![], 42)),
            ("/api/v1/presentation/tracks", page(vec![], 42)),
            (
                "/api/v1/labels",
                page(
                    vec![
                        json!({"reference":"label:fictional","name":"Fictional","release_count":0}),
                    ],
                    42,
                ),
            ),
            (
                "/api/v1/label",
                json!({"reference":"label:fictional","name":"Fictional","releases":[]}),
            ),
            (
                "/api/v1/labels",
                page(vec![json!({"reference":"label:fictional"})], 43),
            ),
        ]);
    }
    let (authority, worker) = test_support::replies(replies);
    let answer = test_support::client(authority).snapshot();
    worker.join().unwrap();
    assert_eq!(
        answer.unwrap_err(),
        "Le catalogue change pendant la synchronisation. Réessayez."
    );
}
#[test]
fn acoustic_background_paths_are_exact_post_contracts_without_arbitrary_filesystem_routes() {
    for path in [
        "/api/admin/v1/mood-features",
        "/api/me/v1/background-priority",
    ] {
        assert!(allowed("POST", path));
        assert!(!allowed("GET", path));
        assert!(!allowed("DELETE", path));
        assert!(!allowed("POST", &format!("{path}/arbitrary")));
    }
}

#[test]
fn task_cancellation_transmits_no_json_null_in_place_of_an_absent_body() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut bytes = Vec::new();
        while !bytes.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            bytes.push(byte[0]);
            assert!(bytes.len() < 8192);
        }
        let headers = String::from_utf8(bytes).unwrap();
        assert!(headers.starts_with("POST /api/admin/v1/tasks/19/cancel "));
        let length = headers
            .lines()
            .find_map(|line| {
                line.to_ascii_lowercase()
                    .strip_prefix("content-length:")
                    .map(|n| n.trim().parse::<usize>().unwrap())
            })
            .unwrap_or(0);
        let mut body = vec![0; length];
        stream.read_exact(&mut body).unwrap();
        stream
            .write_all(b"HTTP/1.1 202 Accepted\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}")
            .unwrap();
        body
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client
            .request("POST", "/api/admin/v1/tasks/19/cancel", &[], None)
            .unwrap(),
        json!({})
    );
    assert!(worker.join().unwrap().is_empty());
}

#[test]
fn generation_and_completion_routes_admit_only_their_intended_methods() {
    assert!(allowed("POST", "/api/admin/v1/generate"));
    assert!(!allowed("GET", "/api/admin/v1/generate"));
    assert!(allowed("GET", "/api/me/v1/album-listening"));
    assert!(!allowed("PUT", "/api/me/v1/album-listening"));
    assert!(!allowed("POST", "/api/me/v1/album-listening"));
}

#[test]
fn album_decode_route_accepts_only_the_explicit_administrative_post() {
    assert!(allowed("POST", "/api/admin/v1/check"));
    assert!(!allowed("GET", "/api/admin/v1/check"));
}

#[test]
fn artist_logos_request_a_bounded_thumbnail_without_expanding_image_capabilities() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let server = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            request.push(byte[0]);
            assert!(request.len() < 8192);
        }
        let request = String::from_utf8(request).unwrap();
        assert!(request.starts_with("GET /api/v1/artwork?"));
        assert!(request.contains("kind=logo"));
        assert!(request.contains("size=512"));
        stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nContent-Type: image/png\r\nConnection: close\r\n\r\n\x89PNG\r\n\x1a\n").unwrap();
    });
    let client = Client {
        artwork_parental: Arc::default(),
        album_dsp: false,
        native_album_normalization: false,
        native_album_normalization_reuse: false,
        agent: agent(),
        playback_tls: None,
        server,
        token: "fictional".into(),
        account: json!({}),
    };
    assert_eq!(
        client.artwork("artist:fictional", "logo").unwrap(),
        b"\x89PNG\r\n\x1a\n"
    );
    worker.join().unwrap();
}

#[test]
fn network_audio_admits_only_the_explicit_admin_endpoints() {
    assert!(allowed("GET", "/api/admin/v1/network-audio"));
    for action in ["discover", "inspect", "play", "stop"] {
        assert!(allowed(
            "POST",
            &format!("/api/admin/v1/network-audio/{action}")
        ));
        assert!(!allowed(
            "GET",
            &format!("/api/admin/v1/network-audio/{action}")
        ));
    }
    assert!(!allowed("POST", "/api/admin/v1/network-audio/anything"));
    assert!(!allowed("DELETE", "/api/admin/v1/network-audio"));
}

#[test]
fn managed_principal_mutation_refuses_all_case_insensitive_login_spellings() {
    for name in ["phemios-local", "PHEMIOS-LOCAL", "Phemios-Local"] {
        for (method, suffix) in [
            ("PATCH", ""),
            ("DELETE", ""),
            ("DELETE", "/sessions"),
            ("PUT", "/parental"),
        ] {
            let path = format!("/api/admin/v1/accounts/{name}{suffix}");
            assert!(allowed(method, &path));
            assert!(
                managed_account_request(method, &path, "phemios-local").is_err(),
                "{method} {path}"
            );
        }
    }
    assert!(managed_account_request("PUT", "/api/auth/v1/password", "phemios-local").is_err());
}

#[test]
fn managed_principal_guard_does_not_protect_unrelated_prefix_named_accounts() {
    for name in ["phemios-local-child", "phemios-local2"] {
        assert!(
            managed_account_request(
                "PATCH",
                &format!("/api/admin/v1/accounts/{name}"),
                "operator"
            )
            .is_ok()
        );
    }
    assert!(
        managed_account_request("GET", "/api/admin/v1/accounts/phemios-local", "operator").is_ok()
    );
}

#[test]
fn source_review_allows_only_its_bounded_read_and_decision_routes() {
    assert!(allowed("GET", "/api/admin/v1/source-review"));
    assert!(allowed("PATCH", "/api/admin/v1/source-review"));
    assert!(!allowed("DELETE", "/api/admin/v1/source-review"));
    assert!(!allowed("GET", "/api/admin/v1/source-review/../accounts"));
}

#[path = "network_media_admission_tests.rs"]
mod media_admission;

#[test]
fn snapshot_refuses_malformed_present_label_logo_availability() {
    for logo in [json!(null), json!("true"), json!(1)] {
        let summary = json!({"reference":"label:studio","name":"Studio","release_count":0});
        let page =
            |rows: Vec<Value>| json!({"items":rows,"offset":0,"total":rows.len(),"scanned_at":42});
        let (authority, worker) = test_support::replies(vec![
            ("/api/v1/presentation/artists", page(vec![])),
            ("/api/v1/presentation/albums", page(vec![])),
            ("/api/v1/presentation/tracks", page(vec![])),
            ("/api/v1/labels", page(vec![summary])),
            (
                "/api/v1/label",
                json!({"reference":"label:studio","name":"Studio","releases":[],"logo":logo}),
            ),
        ]);
        assert!(test_support::client(authority).snapshot().is_err());
        worker.join().unwrap();
    }
}

#[test]
fn manual_collection_members_are_a_narrow_read_only_capability() {
    assert!(allowed("GET", "/api/me/v1/collection/members"));
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/collection/members"));
    }
    assert!(!allowed("GET", "/api/me/v1/collection/members/../accounts"));
}

#[test]
fn visual_query_codec_is_an_exact_post_only_bridge_route() {
    assert!(allowed("POST", "/api/me/v1/search/editor"));
    for method in ["GET", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/search/editor"));
    }
    assert!(!allowed("POST", "/api/me/v1/search/editor/other"));
}

#[test]
fn folder_requests_have_exact_read_and_selection_routes() {
    assert!(allowed("GET", "/api/me/v1/folders"));
    assert!(allowed("POST", "/api/me/v1/folders/playback"));
    assert!(!allowed("DELETE", "/api/me/v1/folders"));
    assert!(!allowed("GET", "/api/me/v1/folders/../../accounts"));
}

#[test]
fn folder_permission_denial_is_not_reported_as_an_account_login_failure() {
    let detail =
        serde_json::json!({"error":{"code":"library_folder_denied","message":"untrusted"}});
    let message = errors::request_failure(403, "GET", "/api/me/v1/folders", false, Some(&detail));
    assert!(message.contains("droits d’accès"));
    assert!(!message.contains("untrusted"));
    assert!(
        !errors::request_failure(401, "GET", "/api/me/v1/folders", false, Some(&detail))
            .contains("droits d’accès")
    );
}

#[test]
fn a_missing_library_file_suggests_checking_the_disk_and_scanning() {
    let detail = serde_json::json!({"error":{"code":"library_file_missing","message":"untrusted"}});
    let message = errors::request_failure(404, "GET", "/api/me/v1/folders", false, Some(&detail));
    assert!(message.contains("actualisez la bibliothèque"), "{message}");
    assert!(!message.contains("untrusted"));
}

#[test]
fn folder_revision_conflict_names_the_required_refresh_for_each_read() {
    let detail = serde_json::json!({"error":{"code":"library_folders","message":"untrusted"}});
    for (path, expected) in [
        (
            "/api/me/v1/folders",
            "Le dossier a changé ; actualisez la vue.",
        ),
        (
            "/api/me/v1/folders/content",
            "Le fichier a changé. Actualisez le dossier.",
        ),
    ] {
        assert_eq!(
            errors::request_failure(409, "GET", path, false, Some(&detail)),
            expected
        );
    }
    assert!(
        !errors::request_failure(409, "GET", "/api/v1/status", false, Some(&detail))
            .contains("dossier")
    );
}

#[test]
fn client_declared_external_listening_has_one_narrow_mutation_capability() {
    assert!(allowed("POST", "/api/me/v1/external-listening"));
    for method in ["GET", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/external-listening"));
    }
    assert!(!allowed("POST", "/api/me/v1/external-listening/other"));
}

#[test]
fn radio_note_uses_only_the_exact_get_and_put_capabilities() {
    let path = "/api/me/v1/radio-note";
    assert!(allowed("GET", path));
    assert!(allowed("PUT", path));
    for method in ["HEAD", "POST", "PATCH", "DELETE"] {
        assert!(!allowed(method, path));
    }
    assert!(!allowed("GET", "/api/me/v1/radio-note/other"));
    assert!(!allowed("PUT", "/api/me/v1/radio-note/other"));
}

#[test]
fn radio_note_conflicts_explain_how_to_retry_without_echoing_server_text() {
    let path = "/api/me/v1/radio-note";
    let detail = json!({"error":{"code":"radio_note_changed","message":"untrusted"}});
    let refresh = "La note a changé. Actualisez-la avant de réessayer.";
    assert_eq!(
        errors::request_failure(409, "PUT", path, false, Some(&detail)),
        refresh
    );
    assert_ne!(
        errors::request_failure(409, "PUT", path, false, None),
        refresh
    );
}

#[test]
fn home_statistics_only_use_the_read_only_api_capability() {
    assert!(allowed("GET", "/api/me/v1/home-statistics"));
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/home-statistics"));
    }
}

#[test]
fn listen_later_is_explicitly_readable_and_mutable_without_wider_route_authority() {
    assert!(allowed("GET", "/api/me/v1/listen-later"));
    assert!(allowed("POST", "/api/me/v1/listen-later"));
    for method in ["PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/listen-later"));
    }
    assert!(!allowed("POST", "/api/me/v1/listen-later/other"));
}

#[test]
fn unavailable_accounts_and_playback_capacity_have_distinct_safe_diagnostics() {
    let detail = json!({"error":{"code":"accounts_unavailable","message":"untrusted secret"}});
    let accounts = errors::request_failure(503, "GET", "/api/me/v1/playback", false, Some(&detail));
    assert!(accounts.contains("comptes"), "{accounts}");
    assert!(!accounts.contains("occupé") && !accounts.contains("secret"));
    let full = errors::request_failure(
        503,
        "GET",
        "/api/me/v1/playback",
        false,
        Some(&json!({"error":{"code":"playback_busy"}})),
    );
    assert!(full.contains("connexions de lecture"), "{full}");
    assert_ne!(accounts, full);
    let session = errors::request_failure(
        429,
        "POST",
        "/api/auth/v1/session",
        false,
        Some(&json!({"error":{"code":"session_limit"}})),
    );
    assert!(session.contains("session"), "{session}");
}

#[test]
fn catalogue_publication_probe_is_read_only_and_admitted_by_the_native_bridge() {
    assert!(allowed("GET", "/api/v1/library"));
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/v1/library"));
    }
    assert!(!allowed("GET", "/api/v1/library/private"));
}

#[test]
fn music_entity_cards_are_admitted_read_only() {
    assert!(allowed("GET", "/api/v1/music"));
    assert!(allowed("GET", "/api/v1/relations"));
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/v1/music"));
        assert!(!allowed(method, "/api/v1/relations"));
    }
    assert!(!allowed("GET", "/api/v1/music/arbitrary"));
}

#[test]
fn credit_audit_and_subsonic_routes_only_admit_their_explicit_methods() {
    let path = "/api/admin/v1/accounts/listener/subsonic";
    let key = format!("{path}/{}", "a".repeat(64));
    assert!(allowed("GET", "/api/v1/credit-audit"));
    assert!(!allowed("POST", "/api/v1/credit-audit"));
    assert!(allowed("POST", "/api/admin/v1/analysis/import"));
    assert!(allowed("GET", path));
    assert!(allowed("POST", path));
    assert!(allowed("DELETE", &key));
    assert!(!allowed("DELETE", path));
    assert!(!allowed("POST", &key));
    assert!(!allowed("DELETE", &format!("{path}/short")));
}

#[test]
fn eac_routes_only_admit_scoped_reads_and_explicit_checks() {
    assert!(allowed("GET", "/api/v1/analysis/eac"));
    assert!(allowed("POST", "/api/admin/v1/analysis/eac"));
    assert!(!allowed("POST", "/api/v1/analysis/eac"));
    assert!(!allowed("GET", "/api/admin/v1/analysis/eac"));
    assert!(!allowed("GET", "/api/v1/analysis/eac/../../private"));
    let detail =
        serde_json::json!({"error":{"code":"eac_unavailable","message":"untrusted secret"}});
    let message = errors::request_failure(409, "GET", "/api/v1/analysis/eac", false, Some(&detail));
    assert!(message.contains("journaux EAC"), "{message}");
    assert!(!message.contains("occupées") && !message.contains("untrusted"));
}

#[test]
fn invalid_credit_artist_ids_have_a_precise_bounded_message() {
    let detail = serde_json::json!({"error":{"code":"credit_artist_mbid_invalid","message":"untrusted server text"}});
    let message = errors::request_failure(
        400,
        "POST",
        "/api/admin/v1/library-tools/credits",
        false,
        Some(&detail),
    );
    assert!(message.contains("MusicBrainz"));
    assert!(message.contains("artiste"));
    assert!(!message.contains("untrusted"));
}

#[test]
fn integrity_and_forgetting_routes_are_explicit_and_errors_remain_bounded() {
    for path in [
        "/api/admin/v1/library-tools/integrity",
        "/api/admin/v1/library-tools/forget",
    ] {
        assert!(allowed("GET", path));
        assert!(allowed("POST", path));
        assert!(!allowed("DELETE", path));
        assert!(!allowed("GET", &format!("{path}/../../private")));
    }
    let duplicates = "/api/admin/v1/library-tools/integrity/duplicates";
    assert!(allowed("GET", duplicates));
    assert!(!allowed("POST", duplicates));
    let detail =
        serde_json::json!({"error":{"code":"integrity_unavailable","message":"private secret"}});
    let message = super::errors::request_failure(
        409,
        "GET",
        "/api/admin/v1/library-tools/integrity",
        false,
        Some(&detail),
    );
    assert!(message.contains("références d’intégrité"));
    assert!(!message.contains("private secret"));
}

#[test]
fn personal_recovery_allows_only_exact_reads_and_previewed_changes() {
    let path = "/api/me/v1/reattachments";
    assert!(allowed("GET", path));
    assert!(allowed("POST", path));
    for method in ["PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, path));
    }
    assert!(!allowed("POST", "/api/me/v1/reattachments/arbitrary"));
}

#[test]
fn preferred_edition_route_is_an_exact_private_read_write_contract() {
    for method in ["GET", "PUT"] {
        assert!(allowed(method, "/api/me/v1/preferred-edition"));
        assert!(!allowed(method, "/api/me/v1/preferred-edition/arbitrary"));
    }
    for method in ["POST", "PATCH", "DELETE"] {
        assert!(!allowed(method, "/api/me/v1/preferred-edition"));
    }
}

#[test]
fn edition_comparison_is_an_exact_read_only_route() {
    let route = "/api/v1/presentation/edition-comparison";
    assert!(allowed("GET", route));
    assert!(!allowed(
        "GET",
        "/api/v1/presentation/edition-comparison/extra"
    ));
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        assert!(!allowed(method, route));
    }
}

#[test]
fn analysis_archival_errors_explain_the_scope_and_the_sidecar_write_in_french() {
    for (code, expected) in [
        ("analysis_archive_scope", "album"),
        ("analysis_archive_failed", "dossier"),
    ] {
        let detail = serde_json::json!({"error":{"code":code,"message":"private server detail"}});
        let message = errors::request_failure(
            409,
            "POST",
            "/api/admin/v1/analysis/import",
            false,
            Some(&detail),
        );
        assert!(message.contains(expected), "{message}");
        assert!(!message.contains("private server detail"));
    }
}

#[test]
fn album_import_availability_is_a_read_only_supported_endpoint() {
    assert!(allowed("GET", "/api/admin/v1/analysis/import"));
    assert!(!allowed("DELETE", "/api/admin/v1/analysis/import"));
}

#[test]
fn graphical_query_failures_explain_known_validation_errors_without_echoing_unknown_server_text() {
    for (message, expected) in [
        ("Missing numeric value.", "ne contient pas"),
        ("Unknown visual field.", "pas pris en charge"),
        ("private server text", "règle graphique"),
    ] {
        let detail = serde_json::json!({"error":{"code":"invalid_query","message":message}});
        let result = errors::request_failure(
            400,
            "POST",
            "/api/me/v1/search/editor",
            false,
            Some(&detail),
        );
        assert!(result.contains(expected), "{result}");
        assert!(!result.contains("private server text"));
    }
}

#[test]
fn indexed_snapshot_keeps_the_summary_and_never_downloads_other_projections() {
    use std::io::{BufRead, BufReader, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let authority = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let request = BufReader::new(&mut stream).lines().next().unwrap().unwrap();
        assert!(
            request.starts_with("GET /api/v1/presentation/artists?") && request.contains("limit=1")
        );
        let body = json!({
            "scanned_at":42,"catalog_revision":"7","total":8334,"offset":0,"limit":1,
            "items":[{"reference":"artist:first"}],
            "catalogue_on_demand":{"artists":8334,"albums":83334,"labels":20,
                "tracks":1000000,"revision":"7","years":[1970,2024]}
        })
        .to_string();
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
    });
    let mut client = test_support::client(authority);
    client.account["id"] = json!("fixture");
    let snapshot = client.snapshot().unwrap();
    worker.join().unwrap();
    assert_eq!(snapshot["albums"], json!([]));
    assert_eq!(snapshot["artists"], json!([]));
    assert!(snapshot.get("labels").is_none() && snapshot.get("tracks").is_none());
    assert_eq!(snapshot["catalogueOnDemand"]["tracks"], 1000000);
    assert_eq!(snapshot["catalogueOnDemand"]["years"], json!([1970, 2024]));
    assert!(crate::cache::validate(&snapshot).is_ok());
}

#[test]
fn physical_inventory_bridge_exposes_only_exact_owner_routes() {
    for path in ["/api/me/v1/physical-items", "/api/me/v1/physical-photo"] {
        assert!(allowed("GET", path));
    }
    for path in [
        "/api/me/v1/physical-items",
        "/api/me/v1/physical-identify",
        "/api/me/v1/physical-price",
        "/api/me/v1/physical-cover",
    ] {
        assert!(allowed("POST", path));
    }
    assert!(!allowed("POST", "/api/me/v1/physical-photo"));
    assert!(!allowed("GET", "/api/me/v1/physical-cover"));
    assert!(!allowed("GET", "/api/admin/v1/physical-items"));
    assert!(!allowed("DELETE", "/api/me/v1/physical-items"));
    assert!(!allowed("POST", "/api/me/v1/physical-items/../accounts"));
}

#[test]
fn private_inventory_errors_preserve_conflict_context_without_echoing_private_details() {
    let body = json!({"error":{"code":"physical_invalid","message":"secret borrower and path"}});
    let message =
        errors::request_failure(409, "POST", "/api/me/v1/physical-items", false, Some(&body));
    assert!(message.contains("a changé"));
    assert!(!message.contains("secret"));
    let message =
        errors::request_failure(400, "POST", "/api/me/v1/physical-items", false, Some(&body));
    assert!(message.contains("prêts"));
    assert!(!message.contains("borrower"));
}

#[test]
fn physical_identification_reports_busy_network_and_invalid_responses_without_echoing_provider_text()
 {
    for (code, expected) in [
        ("physical_provider_busy", "HTTP 503"),
        ("physical_cover_unavailable", "Aucune pochette"),
        ("physical_discogs_unlinked", "ID Discogs"),
        ("physical_provider_limited", "HTTP 429"),
        ("physical_provider_network", "connexion réseau"),
        (
            "physical_provider_invalid_response",
            "réponse de MusicBrainz est invalide",
        ),
    ] {
        let detail = json!({"error":{"code":code,"message":"untrusted private URL"}});
        let message = errors::request_failure(
            502,
            "POST",
            "/api/me/v1/physical-identify",
            false,
            Some(&detail),
        );
        assert!(message.contains(expected), "{message}");
        assert!(!message.contains("untrusted"));
    }
}

#[test]
fn artwork_review_failures_are_actionable_without_echoing_provider_details() {
    for (code, expected) in [
        ("artwork_candidate_expired", "expiré"),
        ("artwork_provider_failed", "sources externes"),
        (
            "artwork_exists",
            "Un visuel est déjà enregistré. Actualisez le diagnostic.",
        ),
    ] {
        let detail = json!({"error":{"code":code,"message":"untrusted private URL"}});
        let result = errors::request_failure(
            410,
            "POST",
            "/api/admin/v1/label-logo",
            false,
            Some(&detail),
        );
        assert!(result.contains(expected), "{result}");
        assert!(!result.contains("untrusted"));
    }
}

#[test]
fn personal_local_administrators_can_manage_passwords_and_create_accounts_after_initialization() {
    assert!(managed_account_request("POST", "/api/admin/v1/accounts", "phemios-local").is_err());
    assert!(managed_account_request("POST", "/api/admin/v1/accounts", "operator").is_ok());
    assert!(managed_account_request("PUT", "/api/auth/v1/password", "operator").is_ok());
}

#[test]
fn personal_account_names_cannot_recreate_the_technical_principal() {
    for name in ["phemios-local", " PHEMIOS-LOCAL ", ""] {
        assert!(personal_account_name(name).is_err());
    }
    assert!(personal_account_name("operator").is_ok());
}

#[test]
fn logout_of_a_revoked_session_completes_without_masking_other_http_errors() {
    for (method, path, status, succeeds) in [
        ("DELETE", "/api/auth/v1/session", 401, true),
        ("DELETE", "/api/auth/v1/session", 204, true),
        ("DELETE", "/api/auth/v1/session", 500, false),
        ("GET", "/api/auth/v1/session", 401, false),
        ("GET", "/api/v1/status", 401, false),
    ] {
        let (authority, worker) = test_support::status_response(method, path, status);
        let result = test_support::client(authority).request(method, path, &[], None);
        worker
            .join()
            .unwrap_or_else(|_| panic!("fixture {method} {path} {status}: {result:?}"));
        assert_eq!(
            result.is_ok(),
            succeeds,
            "{method} {path} {status}: {result:?}"
        );
        if succeeds {
            assert_eq!(result.unwrap(), Value::Null);
        }
    }
}

#[test]
fn personal_backup_errors_use_known_messages_without_echoing_private_details() {
    for (status, code, expected) in [
        (409, "account_backup_changed", "aperçu"),
        (500, "account_backup_unavailable", "données existantes"),
        (400, "account_backup_refused", "format du document"),
    ] {
        let detail = json!({"error":{"code":code,"message":"private account document"}});
        let message =
            errors::request_failure(status, "POST", "/api/me/v1/backup", false, Some(&detail));
        assert!(message.contains(expected), "{message}");
        assert!(!message.contains("private account document"));
    }
}

#[test]
fn file_tag_bridge_allows_only_explicit_post_routes() {
    for path in [
        "/api/admin/v1/file-tags/read",
        "/api/admin/v1/file-tags/pictures",
        "/api/admin/v1/file-tags/write",
        "/api/admin/v1/file-tags/musicbrainz",
        "/api/admin/v1/file-tags/identify",
    ] {
        assert!(allowed("POST", path));
        for method in ["GET", "PUT", "DELETE", "PATCH"] {
            assert!(!allowed(method, path));
        }
    }
    assert!(!allowed(
        "POST",
        "/api/admin/v1/file-tags/write/../accounts"
    ));
    let body = json!({"error":{"code":"file_tags_approval_required","message":"untrusted text"}});
    let message = errors::request_failure(
        403,
        "POST",
        "/api/admin/v1/file-tags/write",
        false,
        Some(&body),
    );
    assert!(message.contains("administrateur principal"));
    assert!(!message.contains("untrusted text"));
}

#[test]
fn identification_failures_explain_missing_tools_and_credentials_without_echoing_provider_text() {
    for (code, expected) in [
        ("file_tags_fpcalc_required", "Chromaprint"),
        ("file_tags_acoustid_key_required", "application"),
        ("file_tags_acoustid_refused", "refusé"),
        (
            "file_tags_acoustid_application_key_invalid",
            "refuse la clé d’application",
        ),
        (
            "file_tags_acoustid_user_key_invalid",
            "refuse la clé utilisateur",
        ),
        (
            "file_tags_acoustid_user_key_required",
            "exige la clé utilisateur",
        ),
        ("file_tags_fingerprint_failed", "analyser"),
        ("file_tags_acoustid_unavailable", "joindre"),
    ] {
        let detail = json!({"error":{"code":code,"message":"fictional-sensitive-provider-detail"}});
        let message = errors::request_failure(
            400,
            "POST",
            "/api/admin/v1/file-tags/identify",
            false,
            Some(&detail),
        );
        assert!(message.contains(expected), "{message}");
        assert!(!message.contains("fictional-sensitive-provider-detail"));
    }
}

#[test]
fn a_contribution_failure_says_what_happened_to_the_tracks() {
    for (code, expected) in [
        ("acoustid_user_key_required", "clé utilisateur"),
        ("acoustid_key_refused", "clé d’application"),
        ("acoustid_rate_limited", "attendre"),
        ("acoustid_unavailable", "restent proposées"),
        ("acoustid_ledger_unavailable", "Rien n’a été envoyé"),
    ] {
        let detail = json!({"error":{"code":code,"message":"provider detail"}});
        let message = errors::request_failure(
            400,
            "POST",
            "/api/admin/v1/library-tools/acoustid",
            false,
            Some(&detail),
        );
        assert!(message.contains(expected), "{message}");
    }
}
