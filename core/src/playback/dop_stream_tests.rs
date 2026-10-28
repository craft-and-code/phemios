use super::*;
type Peer = tungstenite::WebSocket<std::net::TcpStream>;
use std::sync::atomic::{AtomicBool, Ordering};
#[derive(Default)]
struct Record {
    words: Mutex<Vec<u16>>,
    opens: Mutex<Vec<wire::Header>>,
    closed: AtomicBool,
    muted: AtomicBool,
    paused: AtomicBool,
    completed: AtomicBool,
}
struct Mock {
    header: wire::Header,
    record: Arc<Record>,
    supplied: u64,
    consumed: u64,
    eof: bool,
    close_frames: u64,
    close_error: bool,
    trigger: Option<mpsc::SyncSender<Command>>,
    complete_after: u32,
    polls: u32,
}
impl Sink for Mock {
    fn write(&mut self, words: &[Payload]) -> Result<usize, String> {
        self.record
            .words
            .lock()
            .unwrap()
            .extend(words.iter().map(|word| word.0));
        self.supplied += (words.len() / self.header.wire.channels()) as u64;
        if let Some(trigger) = self.trigger.take() {
            trigger.send(Command::Pause).unwrap();
        }
        Ok(words.len())
    }
    fn finish(&mut self) -> Result<(), String> {
        if self.supplied != self.header.frames() {
            return Err("short mock input".into());
        }
        self.eof = true;
        Ok(())
    }
    fn poll(&mut self, current: &dyn Fn() -> Result<(), String>) -> Result<Snapshot, String> {
        current()?;
        if self.eof && !self.record.paused.load(Ordering::Acquire) {
            self.consumed = self.supplied;
            self.polls += 1;
            if self.polls >= self.complete_after {
                if self.close_error {
                    return Err("restore failed".into());
                }
                self.record.completed.store(true, Ordering::Release);
            }
        }
        Ok(self.snapshot())
    }
    fn snapshot(&self) -> Snapshot {
        Snapshot {
            position_samples: (self.header.position_samples + self.consumed * 16)
                .min(self.header.source_samples),
            source_rate: self.header.wire.source_rate(),
            source_samples: self.header.source_samples,
            completed: self.eof
                && self.record.completed.load(Ordering::Acquire)
                && self.consumed == self.header.frames(),
            paused: self.record.paused.load(Ordering::Acquire),
            muted: self.record.muted.load(Ordering::Relaxed),
            error: None,
        }
    }
    fn consumed(&self) -> u64 {
        self.consumed
    }
    fn is_admitted(&self) -> bool {
        true
    }
    fn pause(&self) {
        self.record.paused.store(true, Ordering::Release);
    }
    fn resume(&self) {
        self.record.paused.store(false, Ordering::Release);
    }
    fn mute(&self, value: bool) {
        self.record.muted.store(value, Ordering::Relaxed);
    }
    fn close(&mut self) -> Result<(), String> {
        self.consumed = self.consumed.max(self.close_frames).min(self.supplied);
        self.record.closed.store(true, Ordering::Release);
        if self.close_error {
            Err("restore failed".into())
        } else {
            Ok(())
        }
    }
}
fn header(rate: u32, channels: usize, samples: u64, position: u64, epoch: u64) -> Value {
    json!({"type":"format","encoding":"dsd16le","track":"track:dsd","sample_rate":rate/16,"source_rate":rate,"source_samples":samples,"position_samples":position,"duration_ms":samples*1000/u64::from(rate),"position_ms":position*1000/u64::from(rate),"channels":channels,"epoch":epoch})
}
fn state() -> Mutex<State> {
    Mutex::new(State {
        status: "connecting",
        reference: "track:dsd".into(),
        tracks: vec!["track:dsd".into()],
        queue: vec![0],
        queue_id: 7,
        total: 1,
        policy: Policy::Dop,
        ..State::default()
    })
}
fn text(socket: &mut Peer) -> Value {
    loop {
        match socket.read().unwrap() {
            Message::Text(text) => return serde_json::from_str(&text).unwrap(),
            Message::Pong(_) => {}
            other => panic!("unexpected {other:?}"),
        }
    }
}
fn serve(work: impl FnOnce(Peer) + Send + 'static) -> (Client, std::thread::JoinHandle<()>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let socket = tungstenite::accept(tcp).unwrap();
        work(socket);
    });
    (client, peer)
}
fn announce(socket: &mut Peer, value: Value) {
    socket
        .send(Message::Text(value.to_string().into()))
        .unwrap();
}
fn finish(socket: &mut Peer, epoch: u64, frames: u64) {
    announce(socket, json!({"type":"eof","epoch":epoch,"frames":frames}));
    assert_eq!(
        text(socket),
        json!({"type":"ack","epoch":epoch,"frames":frames})
    );
    announce(socket, json!({"type":"saved"}));
    socket.close(None).unwrap();
}
fn mock(header: wire::Header, record: Arc<Record>) -> Mock {
    record.opens.lock().unwrap().push(header);
    Mock {
        header,
        record,
        supplied: 0,
        consumed: 0,
        eof: false,
        close_frames: 0,
        close_error: false,
        trigger: None,
        complete_after: 0,
        polls: 0,
    }
}
#[test]
fn original_words_both_clocks_and_channel_counts_keep_exact_tail_and_ack_carrier_frames() {
    for rate in [2822400, 5644800] {
        for channels in [1, 2] {
            let words = (0..3 * channels)
                .map(|n| 0x8001u16.wrapping_add(n as u16))
                .collect::<Vec<_>>();
            let expected = words.clone();
            let (client, peer) = serve(move |mut socket| {
                let request = text(&mut socket);
                assert_eq!(request["dsd_output"], "dop");
                assert!(request.get("sample_rate").is_none());
                announce(&mut socket, header(rate, channels, 33, 0, 3));
                socket
                    .send(Message::Binary(
                        words
                            .iter()
                            .flat_map(|word| word.to_le_bytes())
                            .collect::<Vec<_>>()
                            .into(),
                    ))
                    .unwrap();
                finish(&mut socket, 3, 3);
            });
            let (_tx, rx) = mpsc::sync_channel(4);
            let state = state();
            let record = Arc::new(Record::default());
            let capture = record.clone();
            let signals = Arc::new(Signals::default());
            signals.dop_muted.store(true, Ordering::Relaxed);
            let result = run_with(
                &client,
                "track:dsd",
                0,
                "@dop/coreaudio:test",
                &rx,
                &state,
                &signals,
                move |header, _| Ok(Box::new(mock(header, capture.clone()))),
            );
            assert!(matches!(result, Ok(None)), "{:?}", result.as_ref().err());
            peer.join().unwrap();
            assert_eq!(*record.words.lock().unwrap(), expected);
            assert!(record.closed.load(Ordering::Acquire));
            assert!(record.muted.load(Ordering::Relaxed));
            let state = state.lock().unwrap();
            assert_eq!(state.dsd.as_ref().unwrap().position, 33);
            assert!(state.confirmed);
        }
    }
}
#[test]
fn resume_seeks_exact_bits_even_when_the_displayed_position_is_zero_milliseconds() {
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 100, 0, 0));
        socket
            .send(Message::Binary(vec![0xaa, 0xaa].into()))
            .unwrap();
        assert_eq!(
            text(&mut socket),
            json!({"type":"seek","epoch":0,"frames":0,"position_samples":16})
        );
        announce(
            &mut socket,
            json!({"type":"reset","epoch":1,"position_samples":16,"position_ms":0}),
        );
        assert_eq!(text(&mut socket), json!({"type":"reset_ack","epoch":1}));
        announce(&mut socket, header(2822400, 1, 100, 16, 1));
        socket
            .send(Message::Binary(
                vec![1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0].into(),
            ))
            .unwrap();
        finish(&mut socket, 1, 6);
    });
    let (_tx, rx) = mpsc::sync_channel(4);
    let state = state();
    state.lock().unwrap().dsd = Some(Position {
        reference: "track:dsd".into(),
        occurrence: 0,
        rate: 2822400,
        samples: 100,
        position: 16,
    });
    let record = Arc::new(Record::default());
    let capture = record.clone();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &Arc::new(Signals::default()),
        move |header, _| Ok(Box::new(mock(header, capture.clone()))),
    );
    assert!(matches!(result, Ok(None)), "{:?}", result.as_ref().err());
    peer.join().unwrap();
    assert_eq!(*record.words.lock().unwrap(), [1, 2, 3, 4, 5, 6]);
    let opens = record.opens.lock().unwrap();
    assert_eq!(opens.len(), 1);
    assert_eq!(opens[0].position_samples, 16);
}
#[test]
fn pause_closes_before_counting_an_inflight_handoff_and_keeps_exact_resume_bits() {
    let record = Arc::new(Record::default());
    let observation = record.clone();
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 1024, 0, 0));
        socket
            .send(Message::Binary(vec![1, 0, 2, 0].into()))
            .unwrap();
        let stop = text(&mut socket);
        assert!(observation.closed.load(Ordering::Acquire));
        assert_eq!(stop, json!({"type":"stop","epoch":0,"frames":1}));
        announce(&mut socket, json!({"type":"saved"}));
        socket.close(None).unwrap();
    });
    let (tx, rx) = mpsc::sync_channel(4);
    let state = state();
    let capture = record.clone();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &Arc::new(Signals::default()),
        move |header, _| {
            let mut sink = mock(header, capture.clone());
            sink.close_frames = 1;
            sink.trigger = Some(tx.clone());
            Ok(Box::new(sink))
        },
    );
    assert!(matches!(result, Ok(Some(Command::Pause))));
    peer.join().unwrap();
    assert_eq!(state.lock().unwrap().dsd.as_ref().unwrap().position, 16);
}
#[test]
fn queued_stop_before_format_never_prepares_a_native_output() {
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        assert_eq!(
            text(&mut socket),
            json!({"type":"stop","epoch":0,"frames":0})
        );
        announce(&mut socket, json!({"type":"saved"}));
        socket.close(None).unwrap();
    });
    let (tx, rx) = mpsc::sync_channel(4);
    tx.send(Command::Stop).unwrap();
    let opened = AtomicBool::new(false);
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state(),
        &Arc::new(Signals::default()),
        |_, _| {
            opened.store(true, Ordering::Relaxed);
            Err("unexpected native output".into())
        },
    );
    assert!(matches!(result, Ok(Some(Command::Stop))));
    assert!(!opened.load(Ordering::Relaxed));
    peer.join().unwrap();
}
#[test]
fn a_pcm_format_is_never_reinterpreted_as_dsd_or_opened_on_the_dac() {
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        let mut value = header(2822400, 2, 33, 0, 0);
        value["encoding"] = "f32le".into();
        announce(&mut socket, value);
    });
    let (_tx, rx) = mpsc::sync_channel(4);
    let opened = AtomicBool::new(false);
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state(),
        &Arc::new(Signals::default()),
        |_, _| {
            opened.store(true, Ordering::Relaxed);
            Err("unexpected output".into())
        },
    );
    assert!(result.is_err());
    assert!(!opened.load(Ordering::Relaxed));
    peer.join().unwrap();
}
#[test]
fn a_short_eof_never_seals_or_completes_an_original_bit_stream() {
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 33, 0, 0));
        socket
            .send(Message::Binary(vec![1, 0, 2, 0].into()))
            .unwrap();
        announce(&mut socket, json!({"type":"eof","epoch":0,"frames":2}));
    });
    let (_tx, rx) = mpsc::sync_channel(4);
    let state = state();
    let record = Arc::new(Record::default());
    let capture = record.clone();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &Arc::new(Signals::default()),
        move |header, _| Ok(Box::new(mock(header, capture.clone()))),
    );
    assert!(result.is_err());
    assert!(!state.lock().unwrap().confirmed);
    assert!(record.closed.load(Ordering::Acquire));
    peer.join().unwrap();
}

#[test]
fn the_final_ack_waits_for_native_drain_and_restoration_after_the_last_handoff() {
    let record = Arc::new(Record::default());
    let observation = record.clone();
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 33, 0, 0));
        socket
            .send(Message::Binary(vec![1, 0, 2, 0, 3, 0].into()))
            .unwrap();
        announce(&mut socket, json!({"type":"eof","epoch":0,"frames":3}));
        loop {
            let ack = text(&mut socket);
            assert_eq!(ack["type"], "ack");
            let frames = ack["frames"].as_u64().unwrap();
            if frames == 3 {
                assert!(observation.completed.load(Ordering::Acquire));
                break;
            }
            assert!(frames < 3);
        }
        announce(&mut socket, json!({"type":"saved"}));
        socket.close(None).unwrap();
    });
    let (_tx, rx) = mpsc::sync_channel(4);
    let capture = record.clone();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state(),
        &Arc::new(Signals::default()),
        move |header, _| {
            let mut sink = mock(header, capture.clone());
            sink.complete_after = 20;
            Ok(Box::new(sink))
        },
    );
    assert!(matches!(result, Ok(None)), "{:?}", result.as_ref().err());
    peer.join().unwrap();
}
#[test]
fn stop_during_resume_reset_retires_immediately_without_an_old_epoch_command_or_output() {
    let (tx, rx) = mpsc::sync_channel(4);
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 100, 0, 4));
        assert_eq!(
            text(&mut socket),
            json!({"type":"seek","epoch":4,"frames":0,"position_samples":16})
        );
        tx.send(Command::Stop).unwrap();
        // Simulate a server stalled before publishing its new epoch.
        assert!(matches!(
            socket.read(),
            Ok(Message::Close(_)) | Err(tungstenite::Error::ConnectionClosed)
        ));
    });
    let state = state();
    state.lock().unwrap().dsd = Some(Position {
        reference: "track:dsd".into(),
        occurrence: 0,
        rate: 2822400,
        samples: 100,
        position: 16,
    });
    let opened = AtomicBool::new(false);
    let started = Instant::now();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &Arc::new(Signals::default()),
        |_, _| {
            opened.store(true, Ordering::Relaxed);
            Err("unexpected output".into())
        },
    );
    assert!(matches!(result, Ok(Some(Command::Stop))));
    assert!(!opened.load(Ordering::Relaxed));
    assert!(started.elapsed() < Duration::from_secs(1));
    assert_eq!(state.lock().unwrap().dsd.as_ref().unwrap().position, 16);
    peer.join().unwrap();
}

#[test]
fn late_restoration_failure_stops_with_all_consumed_frames_without_a_successful_final_ack() {
    for history_failure in [false, true] {
        let record = Arc::new(Record::default());
        let observation = record.clone();
        let (client, peer) = serve(move |mut socket| {
            text(&mut socket);
            announce(&mut socket, header(2822400, 1, 33, 0, 0));
            socket
                .send(Message::Binary(vec![1, 0, 2, 0, 3, 0].into()))
                .unwrap();
            announce(&mut socket, json!({"type":"eof","epoch":0,"frames":3}));
            loop {
                let command = text(&mut socket);
                if command["type"] == "stop" {
                    assert!(observation.closed.load(Ordering::Acquire));
                    assert_eq!(command["frames"], 3);
                    break;
                }
                assert_eq!(command["type"], "ack");
                assert!(command["frames"].as_u64().unwrap() < 3);
            }
            if history_failure {
                announce(
                    &mut socket,
                    json!({"type":"error","message":"history failure"}),
                );
            } else {
                announce(&mut socket, json!({"type":"saved"}));
            }
            socket.close(None).unwrap();
        });
        let (_tx, rx) = mpsc::sync_channel(4);
        let state = state();
        let capture = record.clone();
        let result = run_with(
            &client,
            "track:dsd",
            0,
            "@dop/coreaudio:test",
            &rx,
            &state,
            &Arc::new(Signals::default()),
            move |header, _| {
                let mut sink = mock(header, capture.clone());
                sink.close_error = true;
                sink.complete_after = 8;
                Ok(Box::new(sink))
            },
        );
        let error = match result {
            Err(error) => error,
            _ => panic!("expected restoration failure"),
        };
        assert!(error.contains("restore failed"), "{error}");
        assert_eq!(error.matches("restore failed").count(), 1);
        assert_eq!(error.contains("history failure"), history_failure);
        assert!(!record.completed.load(Ordering::Acquire));
        assert_eq!(state.lock().unwrap().dsd.as_ref().unwrap().position, 33);
        peer.join().unwrap();
    }
}
#[test]
fn private_cursor_presentation_uses_wide_arithmetic_and_refuses_a_zero_clock() {
    let state = state();
    let mut snapshot = Snapshot {
        position_samples: u64::MAX,
        source_samples: u64::MAX,
        source_rate: 2822400,
        completed: false,
        paused: false,
        muted: false,
        error: None,
    };
    publish(&state, snapshot.clone(), "track:dsd", 0).unwrap();
    assert_eq!(
        state.lock().unwrap().position,
        (u128::from(u64::MAX) * 1000 / 2822400) as u64
    );
    snapshot.source_rate = 0;
    assert!(publish(&state, snapshot, "track:dsd", 0).is_err());
}

#[test]
fn commands_after_the_final_ack_wait_for_history_and_never_reopen_the_sealed_epoch() {
    for action in ["seek", "pause", "next", "output", "stop"] {
        let (tx, rx) = mpsc::sync_channel(4);
        let late = Arc::new(Mutex::new(Vec::new()));
        let seen = late.clone();
        let (client, peer) = serve(move |mut socket| {
            text(&mut socket);
            announce(&mut socket, header(2822400, 1, 33, 0, 0));
            socket
                .send(Message::Binary(vec![1, 0, 2, 0, 3, 0].into()))
                .unwrap();
            announce(&mut socket, json!({"type":"eof", "epoch":0, "frames":3}));
            assert_eq!(
                text(&mut socket),
                json!({"type":"ack", "epoch":0, "frames":3})
            );
            tx.send(match action {
                "seek" => Command::Seek(0, 42),
                "pause" => Command::Pause,
                "next" => Command::Next,
                "output" => Command::Output("@dop/coreaudio:next".into()),
                _ => Command::Stop,
            })
            .unwrap();
            // Wake a blocked read. The queued command is observed before the
            // following confirmation; a second ping makes the ordering visible.
            socket.send(Message::Ping(vec![1].into())).unwrap();
            loop {
                match socket.read().unwrap() {
                    Message::Pong(bytes) if bytes.as_ref() == [1] => {
                        announce(&mut socket, json!({"type":"saved"}));
                        socket.send(Message::Ping(vec![2].into())).unwrap();
                    }
                    Message::Pong(bytes) if bytes.as_ref() == [2] => break,
                    Message::Text(value) => {
                        seen.lock().unwrap().push(value.to_string());
                        announce(
                            &mut socket,
                            json!({"type":"error", "message":"epoch already completed"}),
                        );
                        break;
                    }
                    other => panic!("unexpected frame: {other:?}"),
                }
            }
            socket.close(None).unwrap();
        });
        let record = Arc::new(Record::default());
        let capture = record.clone();
        let state = state();
        let result = run_with(
            &client,
            "track:dsd",
            0,
            "@dop/coreaudio:test",
            &rx,
            &state,
            &Arc::new(Signals::default()),
            move |header, _| Ok(Box::new(mock(header, capture.clone()))),
        );
        peer.join().unwrap();
        {
            let late = late.lock().unwrap();
            assert!(late.is_empty(), "{action}: {late:?}");
        }
        let retained = match result {
            Ok(Some(command)) => command,
            other => panic!("{action}: lost terminal command: {:?}", other.err()),
        };
        assert!(match (action, retained) {
            ("seek", Command::Seek(0, 42))
            | ("pause", Command::Pause)
            | ("next", Command::Next)
            | ("stop", Command::Stop) => true,
            ("output", Command::Output(device)) => device == "@dop/coreaudio:next",
            _ => false,
        });
        assert!(state.lock().unwrap().confirmed);
        assert!(record.closed.load(Ordering::Acquire));
        assert_eq!(record.opens.lock().unwrap().len(), 1);
    }
}

#[test]
fn a_failed_confirmation_after_final_ack_preserves_the_error_without_a_late_stop() {
    let late = Arc::new(Mutex::new(Vec::new()));
    let seen = late.clone();
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 33, 0, 0));
        socket
            .send(Message::Binary(vec![1, 0, 2, 0, 3, 0].into()))
            .unwrap();
        announce(&mut socket, json!({"type":"eof", "epoch":0, "frames":3}));
        assert_eq!(
            text(&mut socket),
            json!({"type":"ack", "epoch":0, "frames":3})
        );
        announce(
            &mut socket,
            json!({"type":"error", "message":"history verification failed"}),
        );
        if let Ok(Message::Text(value)) = socket.read() {
            seen.lock().unwrap().push(value.to_string());
        }
    });
    let (_tx, rx) = mpsc::sync_channel(4);
    let state = state();
    let record = Arc::new(Record::default());
    let capture = record.clone();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &Arc::new(Signals::default()),
        move |header, _| Ok(Box::new(mock(header, capture.clone()))),
    );
    peer.join().unwrap();
    let error = result.err().expect("history failure must remain visible");
    assert!(error.contains("history verification failed"), "{error}");
    let late = late.lock().unwrap();
    assert!(late.is_empty(), "{late:?}");
    assert!(!state.lock().unwrap().confirmed);
    assert!(record.closed.load(Ordering::Acquire));
}

struct PreparingControl {
    sink: Mock,
    polls: u32,
    admitted: bool,
    held: AtomicBool,
    signals: Arc<Signals>,
    command: Option<(mpsc::SyncSender<Command>, Command)>,
}
impl Sink for PreparingControl {
    fn write(&mut self, words: &[Payload]) -> Result<usize, String> {
        self.sink.write(words)
    }
    fn finish(&mut self) -> Result<(), String> {
        self.sink.finish()
    }
    fn poll(&mut self, current: &dyn Fn() -> Result<(), String>) -> Result<Snapshot, String> {
        if self.sink.eof {
            self.polls += 1;
            self.admitted = self.polls >= 3;
            if self.admitted
                && let Some((sender, command)) = self.command.take()
            {
                // Player::control/stop sets this immediate flag while the actor
                // is still in native preparation and retains its old identity.
                self.signals.paused.store(true, Ordering::Release);
                sender.send(command).unwrap();
            }
            current()?;
            if self.admitted && !self.held.load(Ordering::Acquire) {
                self.sink.consumed = self.sink.supplied;
            }
        }
        Ok(self.sink.snapshot())
    }
    fn snapshot(&self) -> Snapshot {
        self.sink.snapshot()
    }
    fn consumed(&self) -> u64 {
        self.sink.consumed()
    }
    fn is_admitted(&self) -> bool {
        self.admitted
    }
    fn pause(&self) {
        self.held.store(true, Ordering::Release);
    }
    fn resume(&self) {
        self.held.store(false, Ordering::Release);
    }
    fn mute(&self, value: bool) {
        self.sink.mute(value);
    }
    fn close(&mut self) -> Result<(), String> {
        self.sink.close()
    }
}
#[test]
fn a_control_during_native_preparation_cannot_admit_original_words_before_retirement() {
    for action in ["stop", "pause", "next", "output"] {
        let (tx, rx) = mpsc::sync_channel(4);
        let delivered = Arc::new(Mutex::new(None));
        let seen = delivered.clone();
        let (client, peer) = serve(move |mut socket| {
            text(&mut socket);
            announce(&mut socket, header(2822400, 1, 33, 0, 0));
            socket
                .send(Message::Binary(vec![1, 0, 2, 0, 3, 0].into()))
                .unwrap();
            announce(&mut socket, json!({"type":"eof", "epoch":0, "frames":3}));
            loop {
                let command = text(&mut socket);
                if command["type"] == "stop" {
                    *seen.lock().unwrap() = command["frames"].as_u64();
                    break;
                }
                assert_eq!(command["type"], "ack");
            }
            announce(&mut socket, json!({"type":"saved"}));
            socket.close(None).unwrap();
        });
        let signals = Arc::new(Signals::default());
        let shared = signals.clone();
        let record = Arc::new(Record::default());
        let result = run_with(
            &client,
            "track:dsd",
            0,
            "@dop/coreaudio:test",
            &rx,
            &state(),
            &signals,
            move |header, _| {
                Ok(Box::new(PreparingControl {
                    sink: mock(header, record.clone()),
                    polls: 0,
                    admitted: false,
                    held: AtomicBool::new(false),
                    signals: shared.clone(),
                    command: Some((
                        tx.clone(),
                        match action {
                            "pause" => Command::Pause,
                            "next" => Command::Next,
                            "output" => Command::Output("@dop/coreaudio:next".into()),
                            _ => Command::Stop,
                        },
                    )),
                }))
            },
        );
        peer.join().unwrap();
        assert!(
            matches!(result, Ok(Some(_))),
            "{action}: {:?}",
            result.err()
        );
        assert_eq!(
            *delivered.lock().unwrap(),
            Some(0),
            "{action}: programme escaped before retirement"
        );
    }
}

#[test]
fn a_runtime_seek_releases_the_new_visit_after_admission_despite_the_retained_control_flag() {
    let (tx, rx) = mpsc::sync_channel(4);
    let _commands = tx.clone();
    let record = Arc::new(Record::default());
    let observed = record.clone();
    let signals = Arc::new(Signals::default());
    let controls = signals.clone();
    let (client, peer) = serve(move |mut socket| {
        text(&mut socket);
        announce(&mut socket, header(2822400, 1, 100, 0, 0));
        socket
            .send(Message::Binary(vec![1, 0, 2, 0].into()))
            .unwrap();
        let until = Instant::now() + Duration::from_secs(2);
        while observed.words.lock().unwrap().len() < 2 {
            assert!(Instant::now() < until);
            std::thread::sleep(Duration::from_millis(1));
        }
        // Player.seek retains this PCM callback flag until its new format.
        // Native DoP must use command ownership, not latch that old flag.
        controls.paused.store(true, Ordering::Release);
        tx.send(Command::Seek(0, 42)).unwrap();
        socket.send(Message::Ping(vec![1].into())).unwrap();
        assert_eq!(
            text(&mut socket),
            json!({"type":"seek", "epoch":0, "frames":0, "position_ms":0})
        );
        announce(
            &mut socket,
            json!({"type":"reset", "epoch":1, "position_samples":0, "position_ms":0}),
        );
        assert_eq!(text(&mut socket), json!({"type":"reset_ack", "epoch":1}));
        announce(&mut socket, header(2822400, 1, 100, 0, 1));
        socket
            .send(Message::Binary(
                vec![3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 8, 0, 9, 0].into(),
            ))
            .unwrap();
        finish(&mut socket, 1, 7);
    });
    let capture = record.clone();
    let state = state();
    let result = run_with(
        &client,
        "track:dsd",
        0,
        "@dop/coreaudio:test",
        &rx,
        &state,
        &signals,
        move |header, _| Ok(Box::new(mock(header, capture.clone()))),
    );
    peer.join().unwrap();
    assert!(matches!(result, Ok(None)), "{:?}", result.err());
    assert_eq!(record.opens.lock().unwrap().len(), 2);
    assert_eq!(state.lock().unwrap().seek_id, 42);
    assert!(state.lock().unwrap().confirmed);
}

#[test]
fn an_interrupted_seek_keeps_its_requested_cursor_for_pause_and_output_change() {
    for (wanted, ticket, pause) in [
        (2000, 42, true),
        (2000, 42, false),
        (3000, 43, true),
        (3000, 43, false),
    ] {
        let (tx, rx) = mpsc::sync_channel(4);
        let during_open = tx.clone();
        let _commands = tx.clone();
        let record = Arc::new(Record::default());
        let (client, peer) = serve(move |mut socket| {
            text(&mut socket);
            announce(&mut socket, header(2822400, 1, 28_224_000, 0, 0));
            assert_eq!(
                text(&mut socket),
                json!({
                    "type":"seek", "epoch":0, "frames":0, "position_ms":2000
                })
            );
            if ticket == 43 {
                tx.send(Command::Seek(wanted, ticket)).unwrap();
            }
            tx.send(if pause {
                Command::Pause
            } else {
                Command::Output("@dop/coreaudio:next".into())
            })
            .unwrap();
            socket.send(Message::Ping(vec![1].into())).unwrap();
            loop {
                match socket.read() {
                    Ok(Message::Pong(_)) => {}
                    Ok(Message::Close(_)) | Err(tungstenite::Error::ConnectionClosed) => break,
                    other => panic!(
                        "reset retirement must close without an old-epoch command: {other:?}"
                    ),
                }
            }
        });
        let capture = record.clone();
        let state = state();
        let result = run_with(
            &client,
            "track:dsd",
            0,
            "@dop/coreaudio:test",
            &rx,
            &state,
            &Arc::new(Signals::default()),
            move |header, _| {
                during_open.send(Command::Seek(2000, 42)).unwrap();
                Ok(Box::new(mock(header, capture.clone())))
            },
        );
        peer.join().unwrap();
        assert!(if pause {
            matches!(result, Ok(Some(Command::Pause)))
        } else {
            matches!(result, Ok(Some(Command::Output(ref id))) if id == "@dop/coreaudio:next")
        });
        assert!(record.closed.load(Ordering::Acquire));
        assert!(record.words.lock().unwrap().is_empty());
        let state = state.lock().unwrap();
        assert_eq!(
            state.position, wanted,
            "the actor must resume at the user's requested destination"
        );
        assert_eq!(
            state.seek_id, ticket,
            "the paused/output-replacement cursor must acknowledge its ticket"
        );
        assert!(
            state.dsd.is_none(),
            "the old exact cursor must not override the pending destination"
        );
    }
}

#[test]
fn interruption_after_reset_retains_a_newer_seek_only_after_successful_retirement() {
    for pause in [true, false] {
        for history_failure in [false, true] {
            let (tx, rx) = mpsc::sync_channel(4);
            let during_open = tx.clone();
            let _commands = tx.clone();
            let record = Arc::new(Record::default());
            let (client, peer) = serve(move |mut socket| {
                text(&mut socket);
                announce(&mut socket, header(2822400, 1, 28_224_000, 0, 0));
                assert_eq!(
                    text(&mut socket),
                    json!({
                        "type":"seek", "epoch":0, "frames":0, "position_ms":2000
                    })
                );
                announce(
                    &mut socket,
                    json!({
                        "type":"reset", "epoch":1, "position_samples":5_644_800, "position_ms":2000
                    }),
                );
                assert_eq!(text(&mut socket), json!({"type":"reset_ack", "epoch":1}));
                // The old visit is retired, and the replacement format has
                // not arrived. A newer seek still precedes Pause/output.
                tx.send(Command::Seek(3000, 43)).unwrap();
                tx.send(if pause {
                    Command::Pause
                } else {
                    Command::Output("@dop/coreaudio:next".into())
                })
                .unwrap();
                socket.send(Message::Ping(vec![1].into())).unwrap();
                assert_eq!(
                    text(&mut socket),
                    json!({"type":"stop", "epoch":1, "frames":0})
                );
                announce(
                    &mut socket,
                    if history_failure {
                        json!({"type":"error", "message":"history failure"})
                    } else {
                        json!({"type":"saved"})
                    },
                );
                socket.close(None).unwrap();
            });
            let capture = record.clone();
            let state = state();
            let result = run_with(
                &client,
                "track:dsd",
                0,
                "@dop/coreaudio:test",
                &rx,
                &state,
                &Arc::new(Signals::default()),
                move |header, _| {
                    during_open.send(Command::Seek(2000, 42)).unwrap();
                    Ok(Box::new(mock(header, capture.clone())))
                },
            );
            peer.join().unwrap();
            let state = state.lock().unwrap();
            if history_failure {
                assert!(result.err().unwrap().contains("history failure"));
                assert_eq!(
                    state.seek_id, 0,
                    "failed retirement cannot confirm a pending cursor"
                );
                assert_eq!(state.position, 0);
                assert!(state.dsd.is_some());
            } else {
                assert!(if pause {
                    matches!(result, Ok(Some(Command::Pause)))
                } else {
                    matches!(result, Ok(Some(Command::Output(..))))
                });
                assert_eq!(state.seek_id, 43);
                assert_eq!(state.position, 3000);
                assert!(state.dsd.is_none());
            }
            assert_eq!(record.opens.lock().unwrap().len(), 1);
            assert!(record.words.lock().unwrap().is_empty());
        }
    }
}
