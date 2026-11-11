use super::*;
use crate::playback::{Player, Worker};

#[test]
fn integer_admission_failure_before_output_creation_does_not_block_stop_or_future_pcm_settings() {
    use aede_audio::{dsp::ChannelLayout, format::IntegerPcmFormat};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut socket = tungstenite::accept(tcp).unwrap();
        let request: Value =
            serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(request["pcm_encoding"], "s32le_v1");
        let format = IntegerPcmFormat::new(48000, ChannelLayout::STEREO, 16).unwrap();
        let context = Context::new("track:fixture", 0, 0, format).unwrap();
        socket
            .send(Message::Text(
                json!({"type":"format","epoch":0,"track":"track:fixture","encoding":"s32le_v1","sample_rate":48000,"channels":2,"duration_ms":1000,"position_ms":0,"pcm_integrity":"integer_sha256_v1","integer_pcm":context.document()})
                    .to_string()
                    .into(),
            ))
            .unwrap();
    });
    let player = Player::default();
    // Force SDK admission to fail before its device factory is invoked.
    player.state.lock().unwrap().dsp.render.buffer_ms = 1;
    player
        .start(
            client,
            vec!["track:fixture".into()],
            "@integer/coreaudio:fixture".into(),
            0,
            "bit-perfect",
        )
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(3);
    while player.snapshot().unwrap()["status"] != "error" && Instant::now() < deadline {
        std::thread::yield_now();
    }
    let failure = player.snapshot().unwrap();
    let stopped = player.halt();
    peer.join().unwrap();
    assert_eq!(failure["status"], "error");
    assert_eq!(failure["error"], "invalid exact integer buffering");
    assert_eq!(stopped, Ok(()));
    assert_eq!(player.snapshot().unwrap()["status"], "idle");
    player.control("volume", json!(0.25)).unwrap();
    player
        .control(
            "dsp_profile",
            json!({"version":1,"processing":"shared","normalize":"off","bass":6,"treble":0,"preamp":0}),
        )
        .unwrap();
    assert_eq!(player.snapshot().unwrap()["dsp_settings"]["bass"], 6.);
}

#[test]
fn unconfirmed_integer_cleanup_failure_is_reported_once_before_explicit_retry() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.policy = Policy::Integer;
        state.status = "error";
        state.error = "native integer restoration failed".into();
        state.retirement_confirmed = false;
    }
    let (commands, _receiver) = std::sync::mpsc::sync_channel(1);
    let handle = std::thread::spawn(|| {});
    while !handle.is_finished() {
        std::thread::yield_now();
    }
    *player.worker.lock().unwrap() = Some(Worker { commands, handle });
    assert_eq!(
        player.halt(),
        Err("native integer restoration failed".into())
    );
    assert_eq!(player.snapshot().unwrap()["status"], "error");
    assert_eq!(player.halt(), Ok(()));
    assert_eq!(player.snapshot().unwrap()["status"], "idle");
}
