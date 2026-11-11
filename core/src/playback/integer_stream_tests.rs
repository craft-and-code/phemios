use super::*;
#[test]
fn integer_device_identity_cannot_fall_through_to_an_ordinary_or_dsd_output() {
    assert_eq!(
        device("@integer/coreaudio:fixture").unwrap(),
        "coreaudio:fixture"
    );
    for invalid in [
        "",
        "coreaudio:fixture",
        "@dop/coreaudio:fixture",
        "@integer/wasapi:fixture",
        "@integer/coreaudio:",
        "@integer/coreaudio:bad\n",
    ] {
        assert!(device(invalid).is_err());
    }
}

#[test]
fn final_history_releases_queued_controls_to_the_actor_without_reusing_the_closed_socket() {
    let (tx, rx) = std::sync::mpsc::channel();
    tx.send(Command::Seek(1250, 7)).unwrap();
    let mut pending = None;
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Seek(1250, 7))
    ));
    tx.send(Command::Resume).unwrap();
    pending = Some(Command::Stop);
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Stop)
    ));
    assert!(matches!(rx.try_recv(), Ok(Command::Resume)));
    assert!(completed_command(&mut pending, &rx).is_none());
    drop(tx);
    assert!(matches!(
        completed_command(&mut pending, &rx),
        Some(Command::Stop)
    ));
}

#[test]
fn interactive_integer_notifications_do_not_interrupt_a_seek_before_device_admission() {
    use aede_audio::{dsp::ChannelLayout, format::IntegerPcmFormat, integer_transport::Encoder};
    use std::time::Duration;
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut socket = tungstenite::accept(tcp).unwrap();
        let request: Value =
            serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(request["interactive"], true);
        assert_eq!(request["pcm_encoding"], "s32le_v1");
        let format = IntegerPcmFormat::new(8000, ChannelLayout::MONO, 16).unwrap();
        let context = Context::new("track:one", 0, 0, format).unwrap();
        let mut encoder = Encoder::new(context.clone()).unwrap();
        for event in [
            json!({"type":"queue","epoch":0,"revision":1,"items":[{"occurrence":1,"track":"track:one"}],"current_occurrence":1,"position_ms":0}),
            json!({"type":"format","epoch":0,"track":"track:one","encoding":"s32le_v1","sample_rate":8000,"channels":1,"duration_ms":2000,"position_ms":0,"pcm_integrity":"integer_sha256_v1","integer_pcm":context.document()}),
            json!({"type":"track","epoch":0,"index":0,"track":"track:one","start_frame":0,"duration_ms":2000,"position_ms":0}),
        ] {
            socket
                .send(Message::Text(event.to_string().into()))
                .unwrap();
        }
        let seek: Value = serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(
            seek,
            json!({"type":"seek","epoch":0,"frames":0,"position_ms":1250})
        );
        // Aède may have already sent this old-epoch tail before reading the seek.
        for _ in 0..4 {
            socket
                .send(Message::Binary(
                    encoder.encode(&vec![1; 4000]).unwrap().into(),
                ))
                .unwrap();
        }
        for event in [
            json!({"type":"track_end","epoch":0,"index":0,"track":"track:one","end_frame":16000}),
            json!({"type":"eof","epoch":0,"frames":16000,"integer_pcm":encoder.finish().unwrap()}),
            json!({"type":"reset","epoch":1,"revision":1,"items":[{"occurrence":1,"track":"track:one"}],"current_occurrence":1,"position_ms":1250}),
        ] {
            socket
                .send(Message::Text(event.to_string().into()))
                .unwrap();
        }
        let ack: Value = serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(ack, json!({"type":"reset_ack","epoch":1}));
        // A current source recheck can refuse the next epoch before any DAC opens.
        socket
            .send(Message::Text(
                json!({"type":"error","code":"source_changed","message":"private path"})
                    .to_string()
                    .into(),
            ))
            .unwrap();
    });
    let state = Mutex::new(State {
        status: "connecting",
        policy: Policy::Integer,
        reference: "track:one".into(),
        queue_id: 7,
        index: 0,
        total: 1,
        queue: vec![0],
        tracks: vec!["track:one".into()],
        ..State::default()
    });
    let (_tx, rx) = std::sync::mpsc::sync_channel(4);
    let result = stream(
        &client,
        "track:one",
        1250,
        "@integer/coreaudio:fixture",
        &rx,
        &state,
        &Arc::new(Signals::default()),
    );
    assert!(
        result
            .as_ref()
            .is_err_and(|error| error.contains("Le fichier audio a changé")),
        "{:?}",
        result.as_ref().err()
    );
    let held = state.lock().unwrap();
    assert!(!held.confirmed);
    assert!(held.retirement_confirmed);
    drop(held);
    peer.join().unwrap();
}

#[test]
fn native_integer_refusals_do_not_repeat_the_closed_queue_cascade() {
    let refusal = "integer PCM requires a dedicated active output-only DAC stream";
    let translated = "La sortie PCM entière exige actuellement un DAC USB avec une seule sortie dédiée, sans entrée audio. Utilisez DSP ou Sans DSP avec cette interface.";
    assert_eq!(
        failure(&format!("PCM queue is closed; {refusal}; {refusal}")),
        translated
    );
    assert_eq!(failure(refusal), translated);
    assert_eq!(
        failure(&format!("{refusal}; native restoration failed; {refusal}")),
        format!("{translated}; native restoration failed")
    );
    assert_eq!(
        failure("PCM queue is closed"),
        "La file PCM entière est fermée."
    );
    assert_eq!(
        failure("PCM queue is closed; native restoration failed"),
        "La file PCM entière est fermée.; native restoration failed"
    );
    assert_eq!(
        failure("source changed; cleanup failed"),
        "source changed; cleanup failed"
    );
}

#[test]
fn coreaudio_start_failure_explains_the_native_refusal_without_a_closed_queue_distraction() {
    let translated =
        failure("CoreAudio start native IOProc failed (OSStatus 35); PCM queue is closed");
    assert!(translated.starts_with("Le pilote audio"));
    assert!(translated.contains("CoreAudio 35"));
    assert!(!translated.contains("file PCM"));
}
