use super::*;
#[test]
fn pcm_accepts_only_complete_finite_mono_or_stereo_frames() {
    let bytes: Vec<_> = [0.25_f64, -0.5]
        .into_iter()
        .flat_map(f64::to_le_bytes)
        .collect();
    assert_eq!(pcm(&bytes, 2).unwrap(), vec![[0.25, -0.5]]);
    assert_eq!(pcm(&bytes[..8], 1).unwrap(), vec![[0.25, 0.25]]);
    assert!(pcm(&bytes[..7], 2).is_err());
    assert!(pcm(&f64::NAN.to_le_bytes(), 1).is_err());
    assert!(pcm(&bytes, 3).is_err());
}
#[test]
fn start_is_catalog_scoped_and_preserves_the_server_control_budget() {
    assert!(
        start(
            "/music/private.flac",
            48000,
            super::super::Policy::WithoutEffects
        )
        .is_err()
    );
    assert!(
        start(
            &format!("track:{}", "a".repeat(4096)),
            48000,
            super::super::Policy::WithoutEffects
        )
        .is_err()
    );
    let value: Value = serde_json::from_str(
        &start("track:sample", 48000, super::super::Policy::WithoutEffects).unwrap(),
    )
    .unwrap();
    assert_eq!(value["interactive"], true);
    assert_eq!(value["pcm_encoding"], "f64le");
    assert_eq!(value["normalize"], "off");
    assert_eq!(value["sample_rate"], 48000);
}
#[test]
fn format_preserves_source_offset_but_refuses_wrong_track_rate_or_channels() {
    let value = json!({"type":"format","track":"track:one","encoding":"f64le","sample_rate":48000,"channels":2,"epoch":1,"position_ms":1234,"duration_ms":null});
    let parsed = format(&value, "track:one", 48000).unwrap();
    assert_eq!(parsed.position, 1234);
    assert_eq!(parsed.duration, None);
    assert!(format(&value, "track:other", 48000).is_err());
    assert!(format(&value, "track:one", 44100).is_err());
    for invalid in [json!(3), json!(0), json!(null)] {
        let mut broken = value.clone();
        broken["channels"] = invalid;
        assert!(format(&broken, "track:one", 48000).is_err());
    }
}

#[test]
fn dsp_settings_are_explicit_and_strict_policy_is_refused() {
    let v: Value =
        serde_json::from_str(&start("track:sample", 48000, super::super::Policy::Dsp).unwrap())
            .unwrap();
    assert_eq!(v["normalize"], "album");
    assert!(super::super::Policy::parse("bit-perfect").is_ok());
    assert!(start("track:sample", 48000, super::super::Policy::Integer).is_err());
}

#[test]
fn history_failure_preserves_uncertainty_and_identifies_changed_sources() {
    let unknown = json!({"message":"unrecognised server reason"});
    assert!(failure(&unknown).contains("unrecognised server reason"));
    assert!(
        failure(
            &json!({"message":"history source changed or became unavailable; rescan the library"})
        )
        .contains("Rescannez")
    );
    assert!(
        failure(&json!({"message":"history saving timed out; its final status is uncertain"}))
            .contains("Vérifiez l’historique")
    );
}

#[test]
fn remote_timing_cannot_overflow_crossfade_frame_conversion() {
    let valid = json!({"type":"format","track":"track:one","encoding":"f64le","sample_rate":192000,"channels":2,"epoch":1,"position_ms":0,"duration_ms":1000});
    for field in ["duration_ms", "position_ms"] {
        let mut broken = valid.clone();
        broken[field] = json!(u64::MAX);
        assert!(
            format(&broken, "track:one", 192000).is_err(),
            "accepted {field}"
        );
    }
    let safe = u64::MAX / 192000;
    let mut boundary = valid.clone();
    boundary["duration_ms"] = json!(safe);
    boundary["position_ms"] = json!(safe);
    assert!(format(&boundary, "track:one", 192000).is_ok());
    boundary["duration_ms"] = json!(safe + 1);
    assert!(format(&boundary, "track:one", 192000).is_err());
}

#[test]
fn reset_positions_share_timing_admission_without_restricting_epoch_counters() {
    let value = json!({"position_ms":u64::MAX,"epoch":u64::MAX});
    assert!(milliseconds(&value, "position_ms", 48000).is_err());
    assert_eq!(unsigned(&value, "epoch").unwrap(), u64::MAX);
    assert_eq!(
        milliseconds(&json!({"position_ms":86400000}), "position_ms", 192000).unwrap(),
        86400000
    );
    assert!(milliseconds(&json!({"position_ms":0}), "position_ms", 0).is_err());
}

#[test]
fn floating_headroom_requires_explicit_dsp_policy_and_keeps_original_samples() {
    let mut settings = super::super::dsp_settings::DspSettings::default();
    settings.effects.ceiling_db = Some(-1.);
    for policy in [
        super::super::Policy::Dsp,
        super::super::Policy::WithoutEffects,
    ] {
        let v: Value = serde_json::from_str(
            &start_native("track:sample", policy, settings.clone(), false).unwrap(),
        )
        .unwrap();
        assert_eq!(
            v.get("client_dsp").is_some(),
            policy == super::super::Policy::Dsp
        );
        assert!(v.get("sample_rate").is_none());
    }
    let bytes = 1.25_f64.to_le_bytes();
    assert!(pcm(&bytes, 1).is_err());
    assert_eq!(pcm_with_headroom(&bytes, 1, true).unwrap(), vec![[1.25; 2]]);
    for sample in [f64::NAN, f64::INFINITY, 1_000_001.] {
        assert!(pcm_with_headroom(&sample.to_le_bytes(), 1, true).is_err());
    }
}

#[test]
fn explicit_alac_assumption_is_sent_without_enabling_dsp() {
    let request: serde_json::Value = serde_json::from_str(
        &start_native(
            "track:alac",
            super::super::Policy::WithoutEffects,
            Default::default(),
            true,
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(request["assume_alac_layout"], true);
    assert_eq!(request["normalize"], "off");
    assert!(request.get("client_dsp").is_none());
}

#[test]
fn dsd_pcm_clock_changes_native_decoding_independently_of_device_rate_and_dsp() {
    for policy in [
        super::super::Policy::Dsp,
        super::super::Policy::WithoutEffects,
    ] {
        for rate in [88200, 176400, 352800] {
            let request: Value = serde_json::from_str(
                &start_native_with_rate("track:dsd", policy, Default::default(), false, rate)
                    .unwrap(),
            )
            .unwrap();
            assert!(request.get("sample_rate").is_none());
            assert_eq!(
                request.get("dsd_pcm_rate").cloned(),
                if rate == 88200 {
                    None
                } else {
                    Some(json!(rate))
                }
            );
        }
    }
    assert!(
        start_native_with_rate(
            "track:dsd",
            super::super::Policy::WithoutEffects,
            Default::default(),
            false,
            192000
        )
        .is_err()
    );
    assert!(
        start_native_with_rate(
            "track:dsd",
            super::super::Policy::Dop,
            Default::default(),
            false,
            88200
        )
        .is_err()
    );
}

#[test]
fn a_larger_buffer_does_not_request_a_different_legacy_gain_pipeline() {
    let mut settings = super::super::dsp_settings::DspSettings::default();
    settings.render.buffer_ms = 2000;
    let value: serde_json::Value = serde_json::from_str(
        &start_native("track:example", super::super::Policy::Dsp, settings, false).unwrap(),
    )
    .unwrap();
    assert_eq!(value["pcm_window_ms"], 2500);
    assert!(
        value.get("client_dsp").is_none(),
        "scheduling must retain the existing source/clipping ownership"
    );
    assert_eq!(value["normalize"], "album");
}

#[test]
fn integer_transport_is_validated_by_the_sdk_and_never_admitted_into_the_float_mixer() {
    use aede_audio::{dsp::ChannelLayout, format::IntegerPcmFormat, integer_transport::Context};
    let context = Context::new(
        "track:one",
        1,
        0,
        IntegerPcmFormat::new(48000, ChannelLayout::STEREO, 32).unwrap(),
    )
    .unwrap();
    let mut value = json!({"type":"format","track":"track:one","epoch":1,"position_ms":0,"encoding":"s32le_v1","sample_rate":48000,"channels":2,"pcm_integrity":"integer_sha256_v1","integer_pcm":context.document()});
    assert_eq!(
        Context::from_format(&value, "track:one", 1).unwrap(),
        context
    );
    assert!(format(&value, "track:one", 48000).is_err());
    value["encoding"] = json!("f64le");
    value["pcm_integrity"] = json!("sha256");
    assert!(format(&value, "track:one", 48000).is_err());
}

#[test]
fn the_native_client_can_submit_integer_wire_through_the_shared_exact_adapter() {
    use aede_audio::{
        dsp::ChannelLayout,
        exact_output::{ExactOutputFormat, ExactSampleRepresentation},
        format::IntegerPcmFormat,
        integer_transport::{Context, Encoder, ExactReceiver},
    };
    let fmt = IntegerPcmFormat::new(96000, ChannelLayout::STEREO, 32).unwrap();
    let ctx = Context::new("track:one", 1, 0, fmt).unwrap();
    let output = ExactOutputFormat::new(
        96000,
        ChannelLayout::STEREO,
        ExactSampleRepresentation::Signed32Le,
        Some(32),
    )
    .unwrap();
    let mut encoder = Encoder::new(ctx.clone()).unwrap();
    let mut receiver = ExactReceiver::new(ctx, output, 17).unwrap();
    let samples = [16777217, -16777217, i32::MIN, i32::MAX];
    let packet = encoder.encode(&samples).unwrap();
    let mut submitted = Vec::new();
    receiver
        .receive(&packet, |block| {
            assert_eq!(block.spans[0].token, 17);
            submitted.extend_from_slice(block.encoded);
            Ok(())
        })
        .unwrap();
    assert_eq!(
        submitted,
        samples
            .iter()
            .flat_map(|v| v.to_le_bytes())
            .collect::<Vec<_>>()
    );
    assert!(!receiver.verified());
    let footer = encoder.finish().unwrap();
    let mut complete = false;
    receiver
        .finish(
            &json!({"type":"eof","epoch":1,"frames":2,"integer_pcm":footer}),
            |b| {
                complete = b.spans[0].complete;
                Ok(())
            },
        )
        .unwrap();
    assert!(complete);
    assert!(receiver.verified());
    assert_eq!(receiver.submitted_frames(), 2);
}

#[test]
fn source_programme_boundary_excludes_tails_and_refuses_foreign_or_impossible_counts() {
    let value = serde_json::json!({"track":"track:test","index":0,"end_frame":480,"programme_end_frame":240});
    assert_eq!(
        super::programme_end(&value, 480, "track:test").unwrap(),
        Some(240)
    );
    assert!(super::programme_end(&value, 479, "track:test").is_err());
    assert!(super::programme_end(&value, 480, "track:other").is_err());
    let mut invalid = value;
    invalid["programme_end_frame"] = serde_json::json!(481);
    assert!(super::programme_end(&invalid, 480, "track:test").is_err());
    assert_eq!(
        super::programme_end(&serde_json::json!({}), 480, "track:test").unwrap(),
        None
    );
}

#[test]
fn native_pcm_requires_explicit_matching_speaker_positions() {
    let mut response = json!({"type":"format","encoding":"f64le","track":"track:seven","sample_rate":48000,"channels":8,"channel_mask":0x63f,"epoch":0,"position_ms":0,"duration_ms":100});
    let format = format(&response, "track:seven", 48000).unwrap();
    assert_eq!(format.layout, aede_audio::dsp::ChannelLayout::Mask(0x63f));
    let values = [0.01_f64, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08];
    let bytes: Vec<_> = values.into_iter().flat_map(f64::to_le_bytes).collect();
    assert_eq!(pcm_bus(&bytes, 8, false).unwrap(), vec![values]);
    for mask in [Value::Null, json!(3), json!(0x100000ff_u32)] {
        response["channel_mask"] = mask;
        assert!(super::format(&response, "track:seven", 48000).is_err());
    }
}

#[test]
fn stereo_fallback_cannot_claim_surround_or_unknown_speaker_positions() {
    for (channels, mask) in [(1, 1), (2, 3)] {
        let mut value = json!({"type":"format","track":"track:fallback","encoding":"f64le","sample_rate":48000,"channels":channels,"epoch":0,"position_ms":0,"duration_ms":100});
        assert!(format(&value, "track:fallback", 48000).is_ok());
        value["channel_mask"] = json!(mask);
        assert!(format(&value, "track:fallback", 48000).is_ok());
        for invalid in [
            Value::Null,
            json!(0),
            json!(6),
            json!(0x63f),
            json!("3"),
            json!(u64::MAX),
        ] {
            value["channel_mask"] = invalid;
            assert!(
                format(&value, "track:fallback", 48000).is_err(),
                "contradictory speaker positions must fail before PCM is interpreted"
            );
        }
    }
}

#[test]
fn album_intent_is_explicit_capability_bound_and_never_changes_bypass_requests() {
    let original = start("track:sample", 48000, super::super::Policy::Dsp).unwrap();
    let capable =
        album_profiles_request(original.clone(), true, super::super::Policy::Dsp).unwrap();
    let request: Value = serde_json::from_str(&capable).unwrap();
    assert_eq!(request["album_dsp"], "server");
    assert!(request.get("client_dsp").is_none());
    assert_eq!(
        album_profiles_request(original.clone(), false, super::super::Policy::Dsp).unwrap(),
        original
    );
    assert_eq!(
        album_profiles_request(original.clone(), true, super::super::Policy::WithoutEffects)
            .unwrap(),
        original
    );
}

#[test]
fn album_context_requires_shared_validation_and_client_processing_confirmation() {
    let mut profile = aede_audio::playback::PlaybackProfile::neutral();
    profile.preamp = -3.;
    let document = aede_audio::playback::AlbumProfile::from_profile(&profile)
        .unwrap()
        .document();
    let mut value = json!({"type":"format","encoding":"f64le","track":"track:album","sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"duration_ms":100,"client_dsp":true,"album_dsp":document});
    assert_eq!(
        format(&value, "track:album", 48000)
            .unwrap()
            .album_dsp
            .unwrap()
            .preamp_db(),
        -3.
    );
    value["client_dsp"] = json!(false);
    assert!(format(&value, "track:album", 48000).is_err());
    value["client_dsp"] = json!(true);
    for invalid in [
        Value::Null,
        json!({}),
        json!("{invalid}"),
        json!("x".repeat(8193)),
    ] {
        value["album_dsp"] = invalid;
        assert!(format(&value, "track:album", 48000).is_err());
    }
    profile.effects.equalizer.enabled = true;
    profile.effects.equalizer.bands[0].enabled = true;
    profile.effects.equalizer.bands[0].gain_db = 3.;
    profile.effects.equalizer.right = Some(Box::new(profile.effects.equalizer.clone()));
    profile.effects.equalizer.channels_linked = false;
    value["album_dsp"] = json!(
        aede_audio::playback::AlbumProfile::from_profile(&profile)
            .unwrap()
            .document()
    );
    value["channels"] = json!(1);
    assert!(format(&value, "track:album", 48000).is_err());
}

#[test]
fn album_profile_failures_are_distinct_from_checkpoint_failures_and_do_not_echo_server_text() {
    for (code, expected) in [
        ("album_profile_busy", "Profils DSP occupés"),
        (
            "album_normalization_busy",
            "Préparation du niveau album occupée",
        ),
        (
            "album_normalization_failed",
            "Impossible de préparer le niveau album",
        ),
        (
            "enrichment_playback_busy",
            "Attendez sa fin avant de relancer la lecture",
        ),
        (
            "album_profile_unavailable",
            "Impossible de lire les profils DSP",
        ),
        ("state_failed", "données privées de lecture"),
        ("state_conflict", "autre session"),
    ] {
        let result = failure(&json!({"code":code,"message":"secret server path"}));
        assert!(result.contains(expected), "{result}");
        assert!(!result.contains("secret"));
    }
}

#[test]
fn incompatible_source_transports_have_actionable_french_errors_without_server_text() {
    for (code, expected) in [
        ("unsupported_dsd_output", "Le mode DoP exige un fichier DSD"),
        ("decode_failed", "décoder le fichier audio"),
        ("source_changed", "Rescannez"),
        ("source_unavailable", "fichier audio est indisponible"),
    ] {
        let result =
            failure(&json!({"code":code,"message":"original DSD transport / private detail"}));
        assert!(result.contains(expected), "{result}");
        assert!(!result.contains("private detail"));
    }
}

#[test]
fn source_precision_facts_are_retained_and_malformed_claims_are_refused() {
    let mut value = json!({"type":"format","track":"track:one","encoding":"f64le","sample_rate":48000,"channels":2,"epoch":1,"position_ms":0,"duration_ms":null});
    for precision in [
        json!({"bit_depth":24,"floating":false}),
        json!({"bit_depth":64,"floating":true}),
        json!({"bit_depth":null,"floating":false}),
    ] {
        value["source_precision"] = precision.clone();
        assert_eq!(
            format(&value, "track:one", 48000).unwrap().source_precision,
            Some(precision)
        );
    }
    for precision in [
        json!(null),
        json!({"bit_depth":0,"floating":false}),
        json!({"bit_depth":"24","floating":false}),
        json!({"bit_depth":24,"floating":"false"}),
        json!({"bit_depth":null,"floating":false,"lossless":"true"}),
    ] {
        value["source_precision"] = precision;
        assert!(format(&value, "track:one", 48000).is_err());
    }
}
