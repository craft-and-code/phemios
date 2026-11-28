use super::*;
fn clock() -> Clock {
    Clock {
        preparing: Default::default(),
        programme_frames: std::sync::atomic::AtomicU64::new(u64::MAX),
        evidence: Default::default(),
        consumed: Default::default(),
        generation: Default::default(),
        seek: Default::default(),
        stop: Default::default(),
        confirmed: Default::default(),
        recorded: Default::default(),
    }
}
fn format(sha256: bool, epoch: u64) -> protocol::Format {
    protocol::Format {
        source_precision: None,
        album_dsp: None,
        layout: aede_audio::dsp::ChannelLayout::STEREO,
        pcm_peak: None,
        normalization_reference_lufs: None,
        sha256,
        client_dsp: false,
        rate: 48000,
        channels: 2,
        epoch,
        position: 0,
        duration: None,
    }
}
const EXPECTED: &str = "9171bfc33d967c3b318de9e4c07a46784631f53e15c11562ae16ff8be7ce3478";
#[test]
fn the_advertised_comparison_checks_exact_received_bytes_before_dsp() {
    let clock = clock();
    let mut verifier = Verifier::new(&format(true, 3), &clock).unwrap();
    let bytes = [0.25f64, -0.25]
        .into_iter()
        .flat_map(f64::to_le_bytes)
        .collect::<Vec<_>>();
    verifier.push(&clock, 3, &bytes).unwrap();
    assert_eq!(
        clock.evidence.lock().unwrap().transport.as_ref().unwrap()["status"],
        "pending"
    );
    verifier
        .finish(&serde_json::json!({"pcm_sha256":EXPECTED}), &clock, 3, 1)
        .unwrap();
    assert_eq!(
        clock.evidence.lock().unwrap().transport.as_ref().unwrap()["status"],
        "verified"
    );
    assert_eq!(
        clock.evidence.lock().unwrap().transport.as_ref().unwrap()["scope"],
        "received_f64le_before_client_dsp"
    );
}
#[test]
fn missing_corrupted_and_other_epoch_digests_never_become_natural_verified_completion() {
    for expected in [None, Some("0".repeat(64)), Some("not a digest".into())] {
        let clock = clock();
        let mut verifier = Verifier::new(&format(true, 1), &clock).unwrap();
        verifier.push(&clock, 1, &[0; 16]).unwrap();
        let mut eof = serde_json::json!({});
        if let Some(s) = expected {
            eof["pcm_sha256"] = s.into();
        }
        assert!(verifier.finish(&eof, &clock, 1, 1).is_err());
        assert_eq!(
            clock.evidence.lock().unwrap().transport.as_ref().unwrap()["status"],
            "failed"
        );
    }
    let clock = clock();
    let mut fresh = Verifier::new(&format(true, 2), &clock).unwrap();
    assert!(fresh.push(&clock, 1, &[0; 8]).is_err());
    assert_eq!(
        clock.evidence.lock().unwrap().transport.as_ref().unwrap()["frames"],
        0
    );
    let old = Verifier::new(&format(false, 2), &clock).unwrap();
    old.finish(&serde_json::json!({}), &clock, 2, 0).unwrap();
    assert!(clock.evidence.lock().unwrap().transport.is_none());
}
