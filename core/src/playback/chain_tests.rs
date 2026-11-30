use super::*;
pub(in crate::playback) fn observed() -> Observed {
    Observed::pcm(
        "fixture".into(),
        "catalogue",
        Endpoint {
            revision: 1,
            rate: 48000,
            channels: 2,
            bits: 24,
            sample_format: Some(cpal::SampleFormat::I24),
            kind: "device",
            health: Value::Null,
            consumed: 48000,
        },
        PcmFormat::new(48000, 2).unwrap(),
        None,
        "without-effects",
        PlaybackProfile::neutral(),
        1.,
        None,
    )
}
#[test]
fn actual_neutral_stream_does_not_inherit_selected_policy_or_unknown_source_precision() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.status = "playing";
        state.chain_open = true;
        state.policy = super::super::Policy::Dop;
        state.chain = Some(observed());
    }
    let chain = player.audio_chain().unwrap().unwrap();
    assert_eq!(chain["policy"], "without-effects");
    assert_eq!(chain["precision"], 64);
    assert!(chain["input"]["bits"].is_null());
    assert_eq!(chain["effects"], json!([]));
    player.state.lock().unwrap().status = "ended";
    assert!(player.audio_chain().unwrap().is_none());
}
#[test]
fn benchmark_requires_the_same_paused_open_pcm_route() {
    let player = Player::default();
    {
        let mut state = player.state.lock().unwrap();
        state.status = "playing";
        state.chain_open = true;
        state.chain = Some(observed());
    }
    assert!(player.benchmark_capture("fixture/1/p1").is_err());
    player.state.lock().unwrap().status = "paused";
    assert!(player.benchmark_capture("old/1").is_err());
    assert!(player.benchmark_capture("fixture/1/p1").is_ok());
}

#[test]
fn diagnostic_precision_distinguishes_floating_mantissa_from_word_width() {
    assert_eq!(useful_bits(Some(32), true), Some(24));
    assert_eq!(useful_bits(Some(64), true), Some(53));
    assert_eq!(useful_bits(Some(32), false), Some(32));
    assert_eq!(useful_bits(None, true), None);
}

#[test]
fn closed_paused_stream_is_historical_and_does_not_report_live_buffers() {
    let player = Player::default();
    let mut captured = observed();
    captured.value["health"] = json!({"sample_rate":48000,"queued_frames":480});
    {
        let mut s = player.state.lock().unwrap();
        s.status = "paused";
        s.retirement_confirmed = true;
        s.chain = Some(captured);
    }
    let value = player.audio_chain().unwrap().unwrap();
    assert_eq!(value["live"], false);
    assert_eq!(value["state"], "paused");
    assert!(value["health"].is_null());
    assert_eq!(value["input"]["rate"], 48000);
}
#[test]
fn expired_live_renderer_metrics_are_not_presented_as_current() {
    let player = Player::default();
    let mut captured = observed();
    captured.at -= std::time::Duration::from_secs(5);
    {
        let mut s = player.state.lock().unwrap();
        s.status = "playing";
        s.chain_open = true;
        s.chain = Some(captured);
    }
    assert!(player.audio_chain().unwrap().is_none());
}

#[test]
fn admitted_profile_changes_retire_the_old_identity_without_churning_on_health_updates() {
    let mut slot = Some(observed());
    let original = slot.as_ref().unwrap().value["id"].clone();
    let mut same = observed();
    same.value["consumedFrames"] = json!(96000);
    Observed::replace(&mut slot, same);
    assert_eq!(slot.as_ref().unwrap().value["id"], original);
    let mut changed = observed();
    changed.profile.preamp = -3.;
    Observed::replace(&mut slot, changed);
    assert_ne!(slot.as_ref().unwrap().value["id"], original);
    let player = Player::default();
    {
        let mut s = player.state.lock().unwrap();
        s.status = "paused";
        s.chain = slot;
    }
    assert!(
        player
            .benchmark_capture(original.as_str().unwrap())
            .is_err()
    );
}

#[test]
fn diagnostic_volume_is_the_processors_applied_gain_not_a_pending_slider_target() {
    let base = observed();
    let captured = Observed::pcm(
        "volume".into(),
        "catalogue",
        Endpoint {
            revision: 1,
            rate: 48000,
            channels: 2,
            bits: 24,
            sample_format: Some(cpal::SampleFormat::I24),
            kind: "device",
            health: Value::Null,
            consumed: 48000,
        },
        base.input,
        None,
        "dsp",
        PlaybackProfile::neutral(),
        1.,
        Some(aede_audio::dsp::effects::DspDiagnostics {
            volume: 0.5,
            ..Default::default()
        }),
    );
    assert_eq!(captured.volume, 0.5);
    assert!(
        captured.value["effects"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e == "volume")
    );
}
