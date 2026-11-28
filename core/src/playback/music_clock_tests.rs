use super::*;
use serde_json::json;
#[test]
fn ordinary_pcm_music_keeps_its_source_clock_instead_of_a_48k_default() {
    for rate in [44100, 96000, 192000, 352800, 384000] {
        let detail = json!({"reference":"track:album", "properties":{"sample_rate":rate}});
        assert_eq!(rate_hint(&detail, "track:album").unwrap(), Some(rate));
    }
}
#[test]
fn unsupported_or_unknown_original_clocks_leave_device_adaptation_available() {
    for rate in [Value::Null, json!(2_822_400)] {
        let detail = json!({"reference":"track:album", "properties":{"sample_rate":rate}});
        assert_eq!(rate_hint(&detail, "track:album").unwrap(), None);
    }
}
#[test]
fn hints_cannot_adopt_another_track_or_a_malformed_clock() {
    for detail in [
        json!({"reference":"track:other", "properties":{"sample_rate":44100}}),
        json!({"reference":"track:album", "properties":{"sample_rate":"44100"}}),
    ] {
        assert!(rate_hint(&detail, "track:album").is_err());
    }
}
#[test]
fn a_queued_stop_or_pause_precedes_metadata_and_device_opening() {
    let client = crate::network::test_support::client("http://127.0.0.1:1".into());
    for pause in [true, false] {
        let (tx, rx) = std::sync::mpsc::sync_channel(2);
        tx.send(if pause { Command::Pause } else { Command::Stop })
            .unwrap();
        let prepared = prepare(&client, "track:album", Policy::WithoutEffects, &rx).unwrap();
        assert!(if pause {
            matches!(prepared, Prepared::Control(Command::Pause))
        } else {
            matches!(prepared, Prepared::Control(Command::Stop))
        });
    }
}
#[test]
fn original_word_policies_do_not_start_a_music_metadata_request() {
    let client = crate::network::test_support::client("http://127.0.0.1:1".into());
    let (_tx, rx) = std::sync::mpsc::sync_channel(2);
    for policy in [Policy::Integer, Policy::Dop] {
        assert!(matches!(
            prepare(&client, "track:album", policy, &rx).unwrap(),
            Prepared::Rate(None)
        ));
    }
}

#[test]
fn metadata_is_read_only_and_retirement_after_its_response_precedes_device_admission() {
    use std::io::{Read, Write};
    for (policy, stop) in [
        (Policy::WithoutEffects, false),
        (Policy::WithoutEffects, true),
        (Policy::Dsp, false),
        (Policy::Dsp, true),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        listener.set_nonblocking(true).unwrap();
        let (tx, rx) = std::sync::mpsc::sync_channel(2);
        let _commands = tx.clone();
        let worker = std::thread::spawn(move || {
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
            let mut stream = loop {
                match listener.accept() {
                    Ok((stream, _)) => break stream,
                    Err(error)
                        if error.kind() == std::io::ErrorKind::WouldBlock
                            && std::time::Instant::now() < deadline =>
                    {
                        std::thread::sleep(std::time::Duration::from_millis(2))
                    }
                    Err(error) => panic!("missing source-clock request: {error}"),
                }
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(2)))
                .unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut b = [0];
                stream.read_exact(&mut b).unwrap();
                header.push(b[0]);
                assert!(header.len() < 8192);
            }
            let text = String::from_utf8(header).unwrap();
            assert!(text.starts_with("GET /api/v1/track?ref=track%3Aalbum "));
            assert!(
                text.to_ascii_lowercase()
                    .contains("\r\nx-aede-playback-preparation: 1\r\n"),
                "playback clock preparation must request bounded admission: {text}"
            );
            if stop {
                tx.send(Command::Stop).unwrap();
            }
            let body = r#"{"reference":"track:album","properties":{"sample_rate":44100}}"#;
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        });
        let result = prepare(&client, "track:album", policy, &rx).unwrap();
        worker.join().unwrap();
        assert!(if stop {
            matches!(result, Prepared::Control(Command::Stop))
        } else {
            matches!(result, Prepared::Rate(Some(44100)))
        });
    }
}
