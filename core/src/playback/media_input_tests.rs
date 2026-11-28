use super::*;
fn capture(token: &str, route: MediaRoute) -> MediaCapture {
    MediaCapture {
        token: token.into(),
        rate: 48000,
        route,
        initial: vec![0.; 256],
    }
}
fn packet(token: &str, voice: &str, sequence: u64, active: bool) -> MediaPacket {
    MediaPacket {
        token: token.into(),
        voice: voice.into(),
        sequence,
        active,
        route: MediaRoute::Main,
        samples: vec![0.125, -0.125],
    }
}
#[test]
fn decoded_pcm_keeps_stereo_and_owned_voices_do_not_concatenate_paused_streams() {
    let input = MediaInput::default();
    let mut source = input
        .arm(
            "owner",
            capture("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", MediaRoute::Main),
        )
        .unwrap();
    let mut out = [[0.; 2]; 256];
    assert_eq!(source.read(&mut out).unwrap(), 128);
    input
        .push(
            "owner",
            packet("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "one", 1, true),
        )
        .unwrap();
    input
        .push(
            "owner",
            packet("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "paused", 1, false),
        )
        .unwrap();
    assert_eq!(source.read(&mut out).unwrap(), 1);
    assert_eq!(out[0], [0.125, -0.125]);
    assert_eq!(source.sample_rate(), 48000);
}
#[test]
fn stale_sessions_tokens_and_unselected_frame_routes_cannot_feed_a_successor() {
    let input = MediaInput::default();
    let mut old = input
        .arm(
            "old",
            capture("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", MediaRoute::Main),
        )
        .unwrap();
    let mut current = input
        .arm(
            "new",
            capture("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", MediaRoute::Embedded),
        )
        .unwrap();
    let mut out = [[0.; 2]; 256];
    current.read(&mut out).unwrap();
    assert!(
        input
            .push(
                "old",
                packet("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "voice", 1, true)
            )
            .is_err()
    );
    assert!(
        input
            .push(
                "new",
                packet("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "voice", 1, true)
            )
            .is_err()
    );
    input
        .push(
            "new",
            packet("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "voice", 1, true),
        )
        .unwrap();
    assert_eq!(current.read(&mut out).unwrap(), 0);
    assert!(old.read(&mut out).is_err());
    input.retire("old");
    assert!(current.read(&mut out).is_ok());
}
#[test]
fn invalid_blocks_and_missing_pcm_are_refused_without_unbounded_buffering() {
    let input = MediaInput::default();
    let token = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    let mut source = input
        .arm("owner", capture(token, MediaRoute::Main))
        .unwrap();
    source.read(&mut [[0.; 2]; 256]).unwrap();
    let mut bad = packet(token, "voice", 1, true);
    bad.samples[0] = f64::NAN;
    assert!(input.push("owner", bad).is_err());
    input
        .push("owner", packet(token, "voice", 1, true))
        .unwrap();
    assert!(
        input
            .push("owner", packet(token, "voice", 3, true))
            .is_err()
    );
    assert!(source.read(&mut [[0.; 2]; 256]).is_err());
    input
        .arm("owner", capture(token, MediaRoute::Main))
        .unwrap();
    for sequence in 1..200 {
        let mut frame = packet(token, "voice", sequence, true);
        frame.samples = vec![0.; 2048];
        if input.push("owner", frame).is_err() {
            return;
        }
    }
    panic!("the bounded decoded-media queue must refuse sustained overflow");
}
#[test]
fn priming_cannot_supply_audible_audio_or_an_unadmitted_clock() {
    let input = MediaInput::default();
    let mut value = capture("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", MediaRoute::Main);
    value.initial[0] = 0.125;
    assert!(input.arm("owner", value).is_err());
    let mut value = capture("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", MediaRoute::Main);
    value.rate = 0;
    assert!(input.arm("owner", value).is_err());
}
