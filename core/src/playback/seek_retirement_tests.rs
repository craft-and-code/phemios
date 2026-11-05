use super::*;
use serde_json::{Value, json};
use std::sync::mpsc;
use tungstenite::Message;

#[test]
fn obsolete_seek_voices_do_not_block_audio_and_keep_late_history_confirmation_or_failure() {
    for fail in [false, true] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let (stopped, stopped_rx) = mpsc::channel();
        let (release, released) = mpsc::channel();
        let server = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            ws.read().unwrap();
            ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:old","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
            ws.send(Message::Binary(vec![0; 800].into())).unwrap();
            loop {
                let value: Value =
                    serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                if value["type"] == "stop" {
                    assert_eq!(value["frames"], 80);
                    stopped.send(()).unwrap();
                    released.recv_timeout(Duration::from_secs(3)).unwrap();
                    let reply = if fail {
                        json!({"type":"error","error":{"message":"history unavailable"}})
                    } else {
                        json!({"type":"saved"})
                    };
                    ws.send(Message::Text(reply.to_string().into())).unwrap();
                    ws.close(None).unwrap();
                    break;
                }
                assert_eq!(value["type"], "ack");
            }
        });
        let mut voice = Voice::open(
            &client,
            "track:old".into(),
            0,
            (48000, Policy::WithoutEffects, Default::default(), false),
            0,
            0,
        );
        let deadline = Instant::now() + Duration::from_secs(3);
        while voice.format.is_none() {
            voice.poll().unwrap();
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(1));
        }
        voice.start = Some(0);
        voice.supplied = 80;
        let clock = voice.source.clock.clone();
        clock.consumed.store(80, Ordering::Relaxed);
        let mut retiring = vec![voice];
        retire_voices(&mut retiring).unwrap();
        stopped_rx.recv_timeout(Duration::from_secs(3)).unwrap();
        retire_voices(&mut retiring).unwrap();
        assert_eq!(
            retiring.len(),
            1,
            "pending saved reply must not join the worker"
        );
        assert!(!clock.confirmed.load(Ordering::Acquire));
        release.send(()).unwrap();
        let result = loop {
            let result = retire_voices(&mut retiring);
            if result.is_err() || retiring.is_empty() {
                break result;
            }
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(1));
        };
        server.join().unwrap();
        if fail {
            assert!(result.is_err());
            assert_eq!(retiring.len(), 1);
            assert!(!clock.confirmed.load(Ordering::Acquire));
        } else {
            result.unwrap();
            assert!(retiring.is_empty());
            assert!(clock.confirmed.load(Ordering::Acquire));
        }
    }
}
