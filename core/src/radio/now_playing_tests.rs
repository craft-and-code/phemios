use super::*;

#[test]
fn reads_a_title_after_empty_blocks_without_splitting_apostrophes() {
    let metadata = b"StreamTitle='Example - Don't stop';StreamUrl='';";
    let size = metadata.len().div_ceil(16);
    let mut stream = vec![0, 0, 0, 0, 0, size as u8];
    stream.extend(metadata);
    stream.resize(6 + size * 16, 0);
    assert_eq!(
        icy_title(&mut stream.as_slice(), 2).unwrap().as_deref(),
        Some("Example - Don't stop")
    );
}

#[test]
fn refuses_oversized_intervals_and_handles_empty_or_truncated_streams() {
    assert_eq!(icy_title(&mut &[][..], MAX_INTERVAL + 1).unwrap(), None);
    assert_eq!(icy_title(&mut &[0; 12][..], 2).unwrap(), None);
    assert!(icy_title(&mut &[0, 0, 1][..], 2).is_err());
}

#[test]
fn skips_empty_title_fields_before_the_next_track() {
    let mut stream = Vec::new();
    for block in [
        b"StreamTitle=' ';".as_slice(),
        b"StreamTitle='Band - Song';".as_slice(),
    ] {
        let size = block.len().div_ceil(16);
        stream.extend([0, size as u8]);
        stream.extend(block);
        stream.resize(stream.len() + size * 16 - block.len(), 0);
    }
    assert_eq!(
        icy_title(&mut stream.as_slice(), 1).unwrap().as_deref(),
        Some("Band - Song")
    );
}

#[test]
fn azuracast_endpoint_keeps_the_stream_origin_and_omits_its_query() {
    for address in [
        "https://station.example/live",
        "http://127.0.0.1/listen/example/radio.mp3",
        "https://user:password@station.example/listen/example/radio.mp3",
        "https://station.example/listen/%2Fapi/radio.mp3",
        "https://station.example/listen/example/",
    ] {
        assert!(azuracast_endpoint(&Url::parse(address).unwrap()).is_none());
    }
    let stream =
        Url::parse("https://station.example/listen/example-radio/radio.mp3?source=app").unwrap();
    let (endpoint, shortcode) = azuracast_endpoint(&stream).unwrap();
    assert_eq!(
        endpoint.as_str(),
        "https://station.example/api/nowplaying/example-radio"
    );
    assert_eq!(shortcode, "example-radio");
}

#[test]
fn azuracast_reports_only_current_metadata_from_the_exact_station_and_mount() {
    let stream = Url::parse("https://station.example/listen/example/radio.mp3").unwrap();
    let reply = serde_json::json!({
        "is_online": true,
        "station": {
            "shortcode": "example",
            "listen_url": "https://station.example/listen/example/low.mp3",
            "mounts": [{"url": stream.as_str()}]
        },
        "now_playing": {
            "played_at": 1000,
            "duration": 210.0,
            "song": {"title": " Title ", "artist": "Artist", "album": "  "}
        }
    });
    let parse = |body: &serde_json::Value, now| {
        azuracast_track(&serde_json::to_vec(body).unwrap(), &stream, "example", now)
    };
    let track = parse(&reply, 1050).unwrap();
    assert_eq!(track.title, "Title");
    assert_eq!(track.artist.as_deref(), Some("Artist"));
    assert_eq!(track.album, None);
    assert_eq!(track.duration_seconds, Some(210));

    assert!(parse(&reply, 900).is_none());
    assert!(parse(&reply, 1241).is_none());
    for (pointer, invalid) in [
        ("/is_online", serde_json::json!(false)),
        ("/station/shortcode", serde_json::json!("other")),
        (
            "/station/mounts/0/url",
            serde_json::json!("https://other.example/listen/example/radio.mp3"),
        ),
        ("/now_playing/song/title", serde_json::json!(" ")),
    ] {
        let mut rejected = reply.clone();
        *rejected.pointer_mut(pointer).unwrap() = invalid;
        assert!(parse(&rejected, 1050).is_none());
    }
}
