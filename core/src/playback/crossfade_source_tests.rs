use super::*;
use std::time::Duration;
#[test]
// Tungstenite fixes this callback error type; no production error is enlarged.
#[allow(clippy::result_large_err)]
fn prebuffering_is_not_acknowledged_and_pause_confirms_only_each_rendered_voice() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (reported, received) = mpsc::channel();
    let server = std::thread::spawn(move || {
        let mut workers = Vec::new();
        for _ in 0..2 {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let reported = reported.clone();
            workers.push(std::thread::spawn(move || {
                let mut ws = tungstenite::accept_hdr(tcp, |request: &tungstenite::handshake::server::Request, response| {
                    assert_eq!(request.headers()["authorization"], "Bearer fictional");
                    assert_eq!(request.uri().path(), "/api/me/v1/playback");
                    Ok(response)
                }).unwrap();
                let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                let reference = start["track"].as_str().unwrap().to_owned();
                assert_eq!(start["normalize"], if reference == "track:outgoing" { "off" } else { "album" });
                ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":reference,"sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
                ws.send(Message::Binary(vec![0; 100 * 8].into())).unwrap();
                loop {
                    let message: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                    if message["type"] == "ack" {
                        assert!(message["frames"].as_u64().unwrap() > 0);
                        reported.send((reference.clone(), message["frames"].as_u64().unwrap())).unwrap();
                    } else if message["type"] == "stop" {
                        reported.send((reference, message["frames"].as_u64().unwrap())).unwrap();
                        ws.send(Message::Text(json!({"type":"saved"}).to_string().into())).unwrap();
                        ws.close(None).unwrap();
                        break;
                    } else { panic!("unexpected frame"); }
                }
            }));
        }
        for worker in workers {
            worker.join().unwrap();
        }
    });
    let mut outgoing = Source::open(
        &client,
        "track:outgoing".into(),
        48000,
        0,
        Policy::WithoutEffects,
    );
    let mut incoming = Source::open(&client, "track:incoming".into(), 48000, 0, Policy::Dsp);
    for source in [&outgoing, &incoming] {
        assert!(matches!(next_packet(source).unwrap(), Packet::Format(_)));
        assert!(matches!(next_packet(source).unwrap(), Packet::Samples(_)));
    }
    assert!(received.try_recv().is_err());
    outgoing.clock.consumed.store(80, Ordering::Relaxed);
    incoming.clock.consumed.store(20, Ordering::Relaxed);
    let first = received.recv_timeout(Duration::from_secs(5)).unwrap();
    let second = received.recv_timeout(Duration::from_secs(5)).unwrap();
    let values: std::collections::BTreeMap<_, _> = [first, second].into_iter().collect();
    assert_eq!(values["track:outgoing"], 80);
    assert_eq!(values["track:incoming"], 20);
    // The final stop must include PCM consumed since the preceding timed ACK.
    outgoing.clock.consumed.store(95, Ordering::Relaxed);
    incoming.clock.consumed.store(35, Ordering::Relaxed);
    outgoing.finish().unwrap();
    incoming.finish().unwrap();
    assert!(outgoing.clock.confirmed.load(Ordering::Relaxed));
    assert!(incoming.clock.confirmed.load(Ordering::Relaxed));
    server.join().unwrap();
    let final_values: std::collections::BTreeMap<_, _> = received.into_iter().collect();
    assert_eq!(final_values["track:outgoing"], 95);
    assert_eq!(final_values["track:incoming"], 35);
}

#[test]
fn seeks_reuse_one_authenticated_visit_and_discard_prebuffered_old_audio() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["type"], "start");
        for epoch in 0..=2 {
            ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":epoch,"position_ms":if epoch==0 {0} else if epoch==1 {500} else {200},"duration_ms":1000}).to_string().into())).unwrap();
            ws.send(Message::Binary(vec![0; 100 * 8].into())).unwrap();
            loop {
                let command: Value =
                    serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                if command["type"] == "ack" {
                    continue;
                }
                if epoch < 2 {
                    assert_eq!(command["type"], "seek");
                    assert_eq!(command["epoch"], epoch);
                    assert_eq!(command["frames"], if epoch == 0 { 40 } else { 25 });
                    assert_eq!(command["position_ms"], if epoch == 0 { 500 } else { 200 });
                    ws.send(Message::Text(json!({"type":"reset","epoch":epoch+1,"position_ms":command["position_ms"]}).to_string().into())).unwrap();
                    let ack: Value =
                        serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                    assert_eq!(ack["type"], "reset_ack");
                    assert_eq!(ack["epoch"], epoch + 1);
                    break;
                }
                assert_eq!(command["type"], "stop");
                assert_eq!(command["epoch"], 2);
                assert_eq!(command["frames"], 10);
                ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
                    .unwrap();
                ws.close(None).unwrap();
                return;
            }
        }
    });
    let mut source = Source::open(&client, "track:one".into(), 48000, 0, Policy::Dsp);
    for (position, consumed) in [(500, 40), (200, 25)] {
        let packet = next_packet(&source).unwrap();
        assert!(matches!(packet, Packet::Format(_)));
        // Leave old prefetched PCM queued: it must not appear after the next format.
        source.seek(position, consumed).unwrap();
        assert!(!source.clock.confirmed.load(Ordering::Relaxed));
    }
    let packet = next_packet(&source).unwrap();
    assert!(matches!(packet,Packet::Format(format) if format.position==200));
    assert!(matches!(next_packet(&source).unwrap(), Packet::Samples(_)));
    source.clock.consumed.store(10, Ordering::Relaxed);
    source.finish().unwrap();
    assert!(source.clock.confirmed.load(Ordering::Relaxed));
    server.join().unwrap();
}

fn next_packet(source: &Source) -> Result<Packet, String> {
    let end = Instant::now() + Duration::from_secs(5);
    loop {
        match source.try_recv() {
            Ok(packet) => return packet,
            Err(mpsc::TryRecvError::Empty) if Instant::now() < end => {
                std::thread::sleep(Duration::from_millis(2))
            }
            Err(error) => panic!("Missing source packet: {error}"),
        }
    }
}

#[test]
fn format_budget_requires_fresh_preparation_and_cannot_revive_a_stopped_visit() {
    for (age, stopped, expected) in [
        (Some(1), false, true),
        (Some(13), false, false),
        (Some(1), true, false),
        (None, false, false),
    ] {
        let (tx, packets) = mpsc::sync_channel(4);
        let clock = Arc::new(Clock {
            preparing: Mutex::new(age.map(|age| Instant::now() - Duration::from_secs(age))),
            programme_frames: AtomicU64::new(u64::MAX),
            evidence: Default::default(),
            consumed: Default::default(),
            generation: Default::default(),
            seek: Default::default(),
            stop: AtomicBool::new(stopped),
            confirmed: Default::default(),
            recorded: Default::default(),
        });
        let source = Source {
            prepared_at: Cell::new(None),
            packets,
            generation: 0,
            clock,
            handle: None,
            failure: None,
        };
        let format = protocol::format(&json!({"encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}),"track:one",48000).unwrap();
        tx.send(Envelope {
            generation: 0,
            packet: Ok(Packet::Format(format)),
        })
        .unwrap();
        assert!(matches!(source.try_recv(), Ok(Ok(Packet::Format(_)))));
        assert_eq!(source.take_prepared_at().is_some(), expected);
        assert!(source.take_prepared_at().is_none());
        assert!(!source.preparing_recent().unwrap());
    }
}

#[test]
fn native_album_preparation_is_login_negotiated_and_never_requested_for_other_scopes() {
    use aede_audio::playback::{Normalization, PlaybackProfile};
    use std::io::{Read, Write};
    for (capability, normalization, policy, legacy, expected) in [
        (Some(true), Normalization::Album, Policy::Dsp, false, true),
        (Some(true), Normalization::Album, Policy::Dsp, true, true),
        (None, Normalization::Album, Policy::Dsp, true, false),
        (None, Normalization::Album, Policy::Dsp, false, false),
        (Some(false), Normalization::Album, Policy::Dsp, false, false),
        (Some(true), Normalization::Track, Policy::Dsp, false, false),
        (Some(true), Normalization::Off, Policy::Dsp, false, false),
        (
            Some(true),
            Normalization::Album,
            Policy::WithoutEffects,
            false,
            false,
        ),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let mut tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut header = Vec::new();
            while !header.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                tcp.read_exact(&mut byte).unwrap();
                header.push(byte[0]);
                assert!(header.len() < 8192);
            }
            let header = String::from_utf8(header).unwrap();
            assert!(header.starts_with("POST /api/auth/v1/session "));
            let length = header
                .lines()
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("content-length:")
                        .map(|length| length.trim().parse::<usize>().unwrap())
                })
                .unwrap();
            assert!(length < 4096);
            tcp.read_exact(&mut vec![0; length]).unwrap();
            let mut reply = json!({"token":"a".repeat(64),"account":{"id":"test"}});
            if let Some(capability) = capability {
                reply["native_album_normalization"] = json!(capability);
            }
            let body = reply.to_string();
            write!(
                tcp,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            drop(tcp);
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(
                start.get("prepare_album_normalization"),
                expected.then_some(&json!(true))
            );
            if expected {
                assert_eq!(start["client_dsp"], true);
                for _ in 0..2 {
                    ws.send(Message::Text(
                        json!({"type":"preparing","stage":"album_normalization","epoch":0,"revision":1})
                            .to_string()
                            .into(),
                    ))
                    .unwrap();
                }
                ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:album-member","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000,"client_dsp":true,"normalization_reference_lufs":-18}).to_string().into())).unwrap();
                let seek: Value =
                    serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                assert_eq!(seek["type"], "seek");
                ws.send(Message::Text(
                    json!({"type":"reset","epoch":1}).to_string().into(),
                ))
                .unwrap();
                let reset: Value =
                    serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                assert_eq!(reset["type"], "reset_ack");
                ws.send(Message::Text(json!({"type":"preparing","stage":"album_normalization","epoch":1,"revision":1}).to_string().into())).unwrap();
                ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:album-member","sample_rate":48000,"channels":2,"epoch":1,"position_ms":100,"duration_ms":1000,"client_dsp":true,"normalization_reference_lufs":-18}).to_string().into())).unwrap();
            }
            ws.send(Message::Text(
                json!({"type":"error","code":"source_unavailable"})
                    .to_string()
                    .into(),
            ))
            .unwrap();
        });
        let client = Client::login(&address, "test", "fictional").unwrap();
        let mut settings = PlaybackProfile::neutral();
        settings.normalize = normalization;
        settings.legacy = legacy;
        if legacy {
            assert!(!settings.requires_post());
        }
        let mut source = Source::open_native(
            &client,
            "track:album-member".into(),
            if expected { 100 } else { 0 },
            policy,
            settings,
            false,
        );
        if expected {
            assert!(
                matches!(next_packet(&source), Ok(Packet::Format(_))),
                "negotiated preparation must not become a source error or PCM packet"
            );
            assert!(
                !source.preparing_recent().unwrap(),
                "delivered Format retires startup progress"
            );
            assert!(source.take_prepared_at().is_some());
            assert!(
                source.take_prepared_at().is_none(),
                "Format's budget can be acquired only once"
            );
        }
        assert!(next_packet(&source).is_err());
        assert!(source.finish().is_err());
        server.join().unwrap();
    }
}

#[test]
fn preparation_progress_is_local_fresh_bounded_and_never_extends_stop() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client = crate::network::test_support::native_album_client(format!(
        "http://{}",
        listener.local_addr().unwrap()
    ));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let _ = ws.read().unwrap();
        ws.send(Message::Text(
            json!({"type":"preparing","stage":"album_normalization"})
                .to_string()
                .into(),
        ))
        .unwrap();
        let stop: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop["type"], "stop");
        assert_eq!(stop["frames"], 0);
        // In-flight source work cannot revive PCM or extend the stop confirmation.
        ws.send(Message::Text(
            json!({"type":"preparing","stage":"album_normalization"})
                .to_string()
                .into(),
        ))
        .unwrap();
        ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
            .unwrap();
        ws.close(None).unwrap();
    });
    let mut settings = aede_audio::playback::PlaybackProfile::neutral();
    settings.normalize = aede_audio::playback::Normalization::Album;
    let mut source =
        Source::open_native(&client, "track:one".into(), 0, Policy::Dsp, settings, false);
    let deadline = Instant::now() + Duration::from_secs(3);
    while !source.preparing_recent().unwrap() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(2));
    }
    assert!(source.preparing_recent().unwrap());
    assert!(matches!(source.try_recv(), Err(mpsc::TryRecvError::Empty)));
    assert_eq!(source.clock.consumed.load(Ordering::Relaxed), 0);
    *source.clock.preparing.lock().unwrap() = Some(Instant::now() - Duration::from_secs(13));
    assert!(
        !source.preparing_recent().unwrap(),
        "old work never renews startup"
    );
    *source.clock.preparing.lock().unwrap() = Some(Instant::now());
    source.finish().unwrap();
    assert!(
        !source.preparing_recent().unwrap(),
        "Stop cannot be extended by preparation"
    );
    assert!(source.clock.confirmed.load(Ordering::Relaxed));
    assert_eq!(source.clock.consumed.load(Ordering::Relaxed), 0);
    server.join().unwrap();
}

#[test]
fn preparation_events_require_the_requested_scope_and_must_precede_format() {
    for (after_format, supported, stage, epoch) in [
        (false, false, "album_normalization", 0),
        (true, true, "album_normalization", 0),
        (false, true, "unknown", 0),
        (false, true, "album_normalization", 1),
    ] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let client = if supported {
            crate::network::test_support::native_album_client(address)
        } else {
            crate::network::test_support::client(address)
        };
        let server = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            let _ = ws.read().unwrap();
            if after_format {
                ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000,"client_dsp":true}).to_string().into())).unwrap();
            }
            ws.send(Message::Text(
                json!({"type":"preparing","stage":stage,"epoch":epoch})
                    .to_string()
                    .into(),
            ))
            .unwrap();
            let _ = ws.read();
        });
        let mut settings = aede_audio::playback::PlaybackProfile::neutral();
        settings.normalize = aede_audio::playback::Normalization::Album;
        let mut source =
            Source::open_native(&client, "track:one".into(), 0, Policy::Dsp, settings, false);
        if after_format {
            assert!(matches!(next_packet(&source), Ok(Packet::Format(_))));
        }
        assert!(next_packet(&source).is_err());
        assert!(!source.preparing_recent().unwrap());
        assert!(source.finish().is_err());
        server.join().unwrap();
    }
}

#[test]
fn delayed_retired_confirmation_does_not_block_the_active_producer() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (stopping, stopped) = mpsc::channel();
    let (release, saving) = mpsc::channel();
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let _: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:retired","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        ws.send(Message::Binary(vec![0; 100 * 8].into())).unwrap();
        loop {
            let command: Value =
                serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            if command["type"] == "stop" {
                assert_eq!(command["frames"], 100);
                stopping.send(()).unwrap();
                saving.recv_timeout(Duration::from_secs(5)).unwrap();
                ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
                    .unwrap();
                ws.close(None).unwrap();
                return;
            }
            assert_eq!(command["type"], "ack");
        }
    });
    let mut source = Source::open(&client, "track:retired".into(), 48000, 0, Policy::Dsp);
    assert!(matches!(next_packet(&source).unwrap(), Packet::Format(_)));
    assert!(matches!(next_packet(&source).unwrap(), Packet::Samples(_)));
    source.clock.consumed.store(100, Ordering::Relaxed);
    let (advanced, advance) = mpsc::channel();
    let producer = std::thread::spawn(move || {
        let worker = source.handle.as_ref().unwrap().thread().id();
        for _ in 0..100 {
            assert!(!source.retire().unwrap());
            assert_eq!(source.handle.as_ref().unwrap().thread().id(), worker);
        }
        let (mut tx, mut rx) = aede_audio::ring::RingBuffer::new(256);
        for _ in 0..256 {
            tx.push([0.25_f32, -0.25]).unwrap();
        }
        let frames = std::iter::from_fn(|| rx.pop().ok()).count();
        advanced.send(frames).unwrap();
        source
    });
    stopped.recv_timeout(Duration::from_secs(5)).unwrap();
    let before_save = advance.recv_timeout(Duration::from_millis(100));
    release.send(()).unwrap();
    let mut source = producer.join().unwrap();
    source.finish().unwrap();
    server.join().unwrap();
    assert_eq!(
        before_save.unwrap(),
        256,
        "the active ring must keep progressing before retired history is confirmed"
    );
    assert!(source.clock.confirmed.load(Ordering::Relaxed));
}

#[test]
fn retired_history_failures_remain_errors_without_claiming_confirmation() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let _: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:retired","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        let stop: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop["type"], "stop");
        ws.send(Message::Text(json!({"type":"error","message":"history storage remained busy; saving was not confirmed"}).to_string().into())).unwrap();
    });
    let mut source = Source::open(&client, "track:retired".into(), 48000, 0, Policy::Dsp);
    assert!(matches!(next_packet(&source).unwrap(), Packet::Format(_)));
    let deadline = Instant::now() + Duration::from_secs(5);
    let error = loop {
        match source.retire() {
            Ok(false) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(2)),
            Err(error) => break error,
            value => panic!("retirement must preserve the worker failure: {value:?}"),
        }
    };
    assert!(error.contains("L’historique est occupé"));
    assert!(!source.clock.confirmed.load(Ordering::Relaxed));
    assert!(source.handle.is_none());
    server.join().unwrap();
    assert_eq!(source.retire(), Err(error.clone()));
    assert_eq!(source.finish(), Err(error));
    assert!(!source.clock.confirmed.load(Ordering::Relaxed));
}

#[test]
fn initial_seek_without_reset_cannot_hold_source_cleanup_indefinitely() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (seeking, sought) = mpsc::channel();
    let (release, released) = mpsc::channel();
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["type"], "start");
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:offset","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        let seek: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(seek["type"], "seek");
        assert_eq!(seek["position_ms"], 500);
        seeking.send(()).unwrap();
        // Keep the connection open without acknowledging reset. Release is a
        // test watchdog, not the production cancellation mechanism.
        released.recv_timeout(Duration::from_secs(20)).unwrap();
    });
    let mut source = Source::open(&client, "track:offset".into(), 48000, 500, Policy::Dsp);
    sought.recv_timeout(Duration::from_secs(5)).unwrap();
    source.clock.stop.store(true, Ordering::Release);
    let deadline = Instant::now() + Duration::from_secs(13);
    while !source.handle.as_ref().unwrap().is_finished() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    let finished_before_release = source.handle.as_ref().unwrap().is_finished();
    release.send(()).unwrap();
    let failure = source.finish().unwrap_err();
    server.join().unwrap();
    assert!(
        finished_before_release,
        "cleanup depended on the unresponsive peer closing its connection"
    );
    assert!(failure.contains("Confirmation"), "{failure}");
    assert!(!source.clock.confirmed.load(Ordering::Relaxed));
}

#[test]
fn delayed_start_format_cannot_cancel_an_already_requested_stop_deadline() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let (stopping, stopped) = mpsc::channel();
    let (release, released) = mpsc::channel();
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["type"], "start");
        let stop: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop["type"], "stop");
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:late","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        stopping.send(()).unwrap();
        released.recv_timeout(Duration::from_secs(20)).unwrap();
    });
    let mut source = Source::open(&client, "track:late".into(), 48000, 0, Policy::Dsp);
    source.clock.stop.store(true, Ordering::Release);
    stopped.recv_timeout(Duration::from_secs(5)).unwrap();
    let deadline = Instant::now() + Duration::from_secs(13);
    while !source.handle.as_ref().unwrap().is_finished() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    let finished_before_release = source.handle.as_ref().unwrap().is_finished();
    release.send(()).unwrap();
    let failure = source.finish().unwrap_err();
    server.join().unwrap();
    assert!(
        finished_before_release,
        "the late format removed the stop timeout"
    );
    assert!(failure.contains("Confirmation"), "{failure}");
    assert!(!source.clock.confirmed.load(Ordering::Relaxed));
}

#[test]
fn queued_audio_tail_after_stop_does_not_override_saved_history() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["type"], "start");
        let stop: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop, json!({"type":"stop","epoch":0,"frames":0}));
        // These were already scheduled by the producer when Stop crossed it.
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:tail","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        ws.send(Message::Binary(vec![0; 16].into())).unwrap();
        ws.send(Message::Text(
            json!({"type":"eof","epoch":0,"frames":2})
                .to_string()
                .into(),
        ))
        .unwrap();
        ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
            .unwrap();
        ws.close(None).unwrap();
    });
    let mut source = Source::open(&client, "track:tail".into(), 48000, 0, Policy::Dsp);
    source.clock.stop.store(true, Ordering::Release);
    let result = source.finish();
    peer.join().unwrap();
    assert_eq!(result, Ok(()));
    assert!(source.clock.confirmed.load(Ordering::Relaxed));
    assert!(matches!(
        source.try_recv(),
        Err(mpsc::TryRecvError::Disconnected)
    ));
}

#[test]
fn ignored_tail_after_stop_never_hides_a_real_history_failure() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let peer = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["type"], "start");
        let stop: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(stop["type"], "stop");
        ws.send(Message::Binary(vec![0; 16].into())).unwrap();
        ws.send(Message::Text(
            json!({"type":"eof","epoch":0,"frames":2})
                .to_string()
                .into(),
        ))
        .unwrap();
        ws.send(Message::Text(json!({"type":"error","message":"history storage remained busy; saving was not confirmed"}).to_string().into())).unwrap();
    });
    let mut source = Source::open(&client, "track:tail-error".into(), 48000, 0, Policy::Dsp);
    source.clock.stop.store(true, Ordering::Release);
    let failure = source.finish().unwrap_err();
    peer.join().unwrap();
    assert!(failure.contains("L’historique est occupé"), "{failure}");
    assert!(!source.clock.confirmed.load(Ordering::Relaxed));
    assert_eq!(source.finish(), Err(failure));
}

#[test]
fn an_older_engine_cannot_silently_supply_guarded_pcm_to_an_advanced_dsp_visit() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["client_dsp"], true);
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        let _ = ws.read();
    });
    let mut settings = super::super::dsp_settings::DspSettings::default();
    settings.effects.ceiling_db = Some(-1.);
    let mut source =
        Source::open_native(&client, "track:one".into(), 0, Policy::Dsp, settings, false);
    assert!(
        next_packet(&source)
            .err()
            .unwrap()
            .contains("ne confirme pas")
    );
    assert!(source.finish().is_err());
    server.join().unwrap();
}

#[test]
fn an_older_engine_cannot_silently_ignore_the_requested_alac_channel_order() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["assume_alac_layout"], true);
        assert_eq!(start["normalize"], "off");
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        let _ = ws.read();
    });
    let mut source = Source::open_native(
        &client,
        "track:one".into(),
        0,
        Policy::WithoutEffects,
        super::super::dsp_settings::DspSettings::default(),
        true,
    );
    let failure = next_packet(&source)
        .err()
        .expect("unconfirmed policy must not publish PCM");
    assert!(
        failure.contains("ne confirme pas l’option ALAC"),
        "{failure}"
    );
    assert!(source.finish().is_err());
    server.join().unwrap();
}

#[test]
fn an_older_engine_cannot_silently_ignore_a_higher_dsd_pcm_clock() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut ws = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["dsd_pcm_rate"], 352800);
        assert_eq!(start["normalize"], "off");
        ws.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:one","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1000}).to_string().into())).unwrap();
        let _ = ws.read();
    });
    let mut source = Source::open_native_with_rate(
        &client,
        "track:one".into(),
        0,
        Policy::WithoutEffects,
        super::super::dsp_settings::DspSettings::default(),
        (false, 352800, false),
    );
    let failure = next_packet(&source)
        .err()
        .expect("unconfirmed policy must not publish PCM");
    assert!(
        failure.contains("ne confirme pas le profil PCM DSD"),
        "{failure}"
    );
    assert!(source.finish().is_err());
    server.join().unwrap();
}

#[test]
fn native_eight_channel_packets_and_eof_acknowledge_frames_instead_of_samples() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client =
        crate::network::test_support::client(format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let tcp = listener.accept().unwrap().0;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut socket = tungstenite::accept(tcp).unwrap();
        let start: Value = serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
        assert_eq!(start["native_channels"], true);
        socket.send(Message::Text(json!({"type":"format","encoding":"f32le","track":"track:eight","sample_rate":48000,"channels":8,"channel_mask":0x63f,"epoch":0,"position_ms":0,"duration_ms":1}).to_string().into())).unwrap();
        let bytes: Vec<_> = (0..3)
            .flat_map(|_| (1..=8).flat_map(|ch| (ch as f32 / 100.).to_le_bytes()))
            .collect();
        socket.send(Message::Binary(bytes.into())).unwrap();
        socket
            .send(Message::Text(
                json!({"type":"eof","epoch":0,"frames":3})
                    .to_string()
                    .into(),
            ))
            .unwrap();
        loop {
            let message: Value =
                serde_json::from_str(socket.read().unwrap().to_text().unwrap()).unwrap();
            assert!(message["frames"].as_u64().unwrap() <= 3);
            if message["frames"] == 3 {
                assert_eq!(message["type"], "ack");
                socket
                    .send(Message::Text(json!({"type":"saved"}).to_string().into()))
                    .unwrap();
                socket.close(None).unwrap();
                break;
            }
            assert_eq!(message["type"], "ack");
        }
    });
    let mut source = Source::open_native(
        &client,
        "track:eight".into(),
        0,
        Policy::WithoutEffects,
        super::super::dsp_settings::DspSettings::neutral(),
        false,
    );
    match next_packet(&source).unwrap() {
        Packet::Format(format) => assert_eq!(format.channels, 8),
        _ => panic!("missing eight-channel format"),
    }
    match next_packet(&source).unwrap() {
        Packet::Samples(frames) => {
            assert_eq!(frames.len(), 3);
            assert_eq!(frames[2], [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08]);
        }
        _ => panic!("missing native frames"),
    }
    assert!(matches!(next_packet(&source).unwrap(), Packet::End));
    source.clock.consumed.store(3, Ordering::Release);
    source.finish().unwrap();
    server.join().unwrap();
}

#[test]
fn album_measurement_preference_never_triggers_a_legacy_calculation_when_disabled() {
    for (measure, reuse) in [(false, false), (false, true), (true, false), (true, true)] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let client = if reuse {
            crate::network::test_support::native_album_reuse_client(address)
        } else {
            crate::network::test_support::native_album_client(address)
        };
        let server = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            let start: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(
                start.get("prepare_album_normalization"),
                (measure || reuse).then_some(&json!(true))
            );
            assert_eq!(
                start.get("measure_album_normalization"),
                reuse.then_some(&json!(measure))
            );
            ws.send(Message::Text(
                json!({"type":"error","code":"source_unavailable"})
                    .to_string()
                    .into(),
            ))
            .unwrap();
        });
        let mut settings = aede_audio::playback::PlaybackProfile::neutral();
        settings.normalize = aede_audio::playback::Normalization::Album;
        let mut source = Source::open_native_with_rate(
            &client,
            "track:album".into(),
            0,
            Policy::Dsp,
            settings,
            (false, 88200, measure),
        );
        assert!(next_packet(&source).is_err());
        assert!(source.finish().is_err());
        server.join().unwrap();
    }
}

#[test]
fn explicitly_requested_album_measurement_refuses_an_unsupported_server_before_connecting() {
    let client = crate::network::test_support::client("http://127.0.0.1:1".into());
    let mut profile = aede_audio::playback::PlaybackProfile::neutral();
    profile.normalize = aede_audio::playback::Normalization::Album;
    let mut source = Source::open_native_with_rate(
        &client,
        "track:one".into(),
        0,
        Policy::Dsp,
        profile,
        (false, 88200, true),
    );
    match next_packet(&source) {
        Err(error) => assert!(
            error.contains("ne permet pas le calcul du niveau album"),
            "{error}"
        ),
        Ok(_) => panic!("unsupported calculation cannot open a PCM visit"),
    }
    assert!(source.finish().is_err());
}

#[test]
fn natural_end_requires_saved_but_not_a_second_transport_confirmation() {
    for saved in [false, true] {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let client = crate::network::test_support::client(format!(
            "http://{}",
            listener.local_addr().unwrap()
        ));
        let server = std::thread::spawn(move || {
            let tcp = listener.accept().unwrap().0;
            tcp.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut ws = tungstenite::accept(tcp).unwrap();
            let _ = ws.read().unwrap();
            let track = "track:last";
            let format = json!({"type":"format","encoding":"f32le","track":track,"sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":1});
            ws.send(Message::Text(format.to_string().into())).unwrap();
            ws.send(Message::Binary(vec![0; 16].into())).unwrap();
            ws.send(Message::Text(
                json!({"type":"eof","epoch":0,"frames":2})
                    .to_string()
                    .into(),
            ))
            .unwrap();
            let ack: Value = serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(ack, json!({"type":"ack","epoch":0,"frames":2}));
            ws.send(Message::Text(
                json!({"type":"recorded","track":track}).to_string().into(),
            ))
            .unwrap();
            if saved {
                ws.send(Message::Text(json!({"type":"saved"}).to_string().into()))
                    .unwrap();
            }
            // Some transports drop TCP without a WebSocket closing handshake.
        });
        let mut source = Source::open(
            &client,
            "track:last".into(),
            48000,
            0,
            Policy::WithoutEffects,
        );
        assert!(matches!(next_packet(&source).unwrap(), Packet::Format(_)));
        assert!(matches!(next_packet(&source).unwrap(), Packet::Samples(_)));
        assert!(matches!(next_packet(&source).unwrap(), Packet::End));
        source.clock.consumed.store(2, Ordering::Release);
        server.join().unwrap();
        assert_eq!(source.finish().is_ok(), saved);
        assert_eq!(source.clock.confirmed.load(Ordering::Acquire), saved);
    }
}
