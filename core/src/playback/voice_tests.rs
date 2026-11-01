use super::*;
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use tungstenite::Message;
#[test]
fn native_source_is_processed_locally_and_acknowledges_only_heard_source_frames() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert!(start.get("sample_rate").is_none());
        assert_eq!(start["normalize"], "track");
        assert_eq!(start["bass"], 0);
        assert_eq!(start["treble"], 0);
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:fixture","sample_rate":44100,"channels":2,"epoch":0,"position_ms":0,"duration_ms":10}).to_string().into())).unwrap();
        let samples: Vec<_> = (0..882).flat_map(|_| 0.125_f32.to_le_bytes()).collect();
        ws.send(Message::Binary(samples.into())).unwrap();
        ws.send(Message::Text(
            json!({"type":"eof","epoch":0,"frames":441})
                .to_string()
                .into(),
        ))
        .unwrap();
        loop {
            let value: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            if value["type"] == "stop" {
                assert_eq!(value["frames"], 441);
                ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
                    .unwrap();
                ws.close(None).unwrap();
                break;
            }
            assert_eq!(value["type"], "ack");
            assert!(value["frames"].as_u64().unwrap() <= 441);
        }
    });
    let mut voice = Voice::open(
        &client,
        "track:fixture".into(),
        0,
        (
            48000,
            Policy::Dsp,
            DspSettings {
                normalize: aede_audio::playback::Normalization::Track,
                preamp: -6.,
                ..DspSettings::default()
            },
            true,
        ),
        0,
        42,
    );
    let deadline = Instant::now() + Duration::from_secs(4);
    while !voice.ended {
        assert!(Instant::now() < deadline);
        voice.poll().unwrap();
        voice.process_own().unwrap();
        std::thread::sleep(Duration::from_millis(1));
    }
    assert!(voice.superseded(Some(1)));
    voice.reserved = true;
    assert!(!voice.superseded(Some(1)));
    assert!(!voice.superseded(None));
    assert!(!voice.superseded(Some(0)));
    assert_eq!(voice.received, 441);
    assert_eq!(voice.converted, 480);
    assert_eq!(voice.frames.len(), 480);
    assert!((voice.frames[240][0] - 0.125 * 10_f32.powf(-6. / 20.)).abs() < 0.00001);
    assert_eq!(
        voice.native_played(10000),
        0,
        "prebuffering is not listening"
    );
    voice.start = Some(100);
    voice.supplied = 480;
    assert_eq!(voice.native_played(99), 0);
    assert_eq!(voice.native_played(340), 220);
    assert_eq!(voice.native_played(579), 440);
    assert_eq!(voice.native_played(580), 441);
    // A causal convolution tail belongs to the delivered visit but not its source cursor.
    voice.tail_frames = 256;
    voice.converted += 256;
    voice.supplied += 256;
    assert_eq!(voice.native_played(580), 440);
    assert_eq!(voice.native_played(835), 440);
    assert_eq!(voice.position(835, 48000), 10);
    voice
        .source
        .clock
        .programme_frames
        .store(220, Ordering::Release);
    assert_eq!(voice.position(835, 48000), 4);
    assert_eq!(
        voice.native_played(835),
        440,
        "ACK still includes delivered source-filter tails"
    );
    voice
        .source
        .clock
        .programme_frames
        .store(u64::MAX, Ordering::Release);
    assert_eq!(voice.native_played(836), 441);
    voice.acknowledge(836);
    voice.finish().unwrap();
    server.join().unwrap();
}
