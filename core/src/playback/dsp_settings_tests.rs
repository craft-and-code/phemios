use super::*;
#[test]
fn idle_dsp_controls_validate_and_retain_the_exact_profile() {
    let player = super::super::Player::default();
    let value = json!({"normalize":"track","bass":6.,"treble":-3.,"preamp":-2.});
    player.control("dsp_settings", value.clone()).unwrap();
    assert_eq!(player.snapshot().unwrap()["dsp_settings"], value);
    for invalid in [
        json!({"normalize":"auto","bass":0,"treble":0,"preamp":0}),
        json!({"normalize":"off","bass":13,"treble":0,"preamp":0}),
        json!({"normalize":"off","bass":0,"treble":0,"preamp":0,"unknown":1}),
    ] {
        assert!(player.control("dsp_settings", invalid).is_err());
        assert_eq!(player.snapshot().unwrap()["dsp_settings"], value);
    }
    let settings = DspSettings::parse(&value).unwrap();
    assert_eq!(settings.gain().unwrap(), -8.);
}

#[test]
fn advanced_profiles_remain_optional_and_refuse_corrupt_controls_without_mutation() {
    let player = super::super::Player::default();
    let profile = json!({"normalize":"album","bass":0.,"treble":0.,"preamp":0.,"true_peak":true,"ceiling_db":-1.,"crossfeed":0.5});
    player.control("dsp_settings", profile.clone()).unwrap();
    assert_eq!(player.snapshot().unwrap()["dsp_settings"], profile);
    for (key, value) in [
        ("crossfeed", json!(1.01)),
        ("ceiling_db", json!(0)),
        ("true_peak", json!("true")),
        ("impulse", json!("private.wav")),
    ] {
        let mut invalid = profile.clone();
        invalid[key] = value;
        assert!(player.control("dsp_settings", invalid).is_err());
        assert_eq!(player.snapshot().unwrap()["dsp_settings"], profile);
    }
}

#[test]
fn native_settings_keep_equalizer_changes_until_the_next_output_capture() {
    let player = super::super::Player::default();
    let mut settings = json!({"normalize":"off","bass":0.,"treble":0.,"preamp":0.});
    let mut profile = DspSettings::default();
    profile.effects.equalizer.enabled = true;
    profile.effects.equalizer.bands[0].gain_db = -3.;
    let eq = profile.value()["equalizer"].clone();
    settings["equalizer"] = eq;
    player.control("dsp_settings", settings.clone()).unwrap();
    assert_eq!(player.snapshot().unwrap()["dsp_settings"], settings);
    let mut invalid = settings.clone();
    invalid["equalizer"]["band_count"] = json!(33);
    assert!(player.control("dsp_settings", invalid).is_err());
    assert_eq!(player.snapshot().unwrap()["dsp_settings"], settings);
}

#[test]
fn whole_profiles_and_legacy_patches_share_the_core_codec_without_discarding_ir() {
    let player = super::super::Player::default();
    let mut profile = DspSettings::neutral();
    profile.effects.crossfeed = 0.3;
    profile.effects.impulse = Some(std::sync::Arc::new(
        aede_audio::dsp::effects::Impulse::new(48000, 1, &[0.5, 0.25]).unwrap(),
    ));
    let text = profile.document().unwrap().to_string();
    assert_eq!(player.profile_document(Some(&text)).unwrap(), text);
    player.control("dsp_profile", json!(text)).unwrap();
    player
        .control("dsp_settings", json!({"preamp":-2.}))
        .unwrap();
    let captured = DspSettings::from_json(&player.profile_document(None).unwrap()).unwrap();
    assert_eq!(captured.effects.impulse, profile.effects.impulse);
    assert!(!captured.legacy);
    assert_eq!(captured.preamp, -2.);
    let before = player.profile_document(None).unwrap();
    assert!(player.control("dsp_profile", json!("{bad}")).is_err());
    assert_eq!(player.profile_document(None).unwrap(), before);
}
#[test]
fn restoring_a_complete_default_profile_removes_previous_owner_resources() {
    let player = super::super::Player::default();
    let mut previous = DspSettings::neutral().document().unwrap();
    previous["impulse"] = json!({"sample_rate":48000,"channels":1,"samples":[0.5]});
    previous["crossfeed"] = json!(0.5);
    player.control("dsp_profile", previous).unwrap();
    assert!(!player.snapshot().unwrap()["convolution"].is_null());
    let default = json!({"normalize":"album","bass":0.,"treble":0.,"preamp":0.});
    player.control("dsp_profile", default.clone()).unwrap();
    let snapshot = player.snapshot().unwrap();
    assert!(snapshot["convolution"].is_null());
    assert_eq!(snapshot["dsp_settings"], default);
}

#[test]
fn generic_profile_bridge_exposes_shared_effects_without_a_new_native_command() {
    let base = DspSettings::default().document().unwrap().to_string();
    let reply: serde_json::Value = serde_json::from_str(
        &super::super::profile_reply(
            &base,
            None,
            Some(r#"{"action":"crossfeed_preset","sample_rate":48000,"id":"light"}"#),
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(reply["profile"]["crossfeed_config"]["feed_db"], 9.5);
    assert_eq!(reply["view"]["effects"]["sample_rate"], 48000);
    assert_eq!(reply["view"]["effects"]["crossfeed_preset_id"], "light");
}

#[test]
fn snapshots_distinguish_the_configured_buffer_from_driver_measurements() {
    let player = super::super::Player::default();
    let mut profile = DspSettings::neutral();
    profile.render.output_rate = Some(96000);
    profile.effects.equalizer.mode = aede_audio::dsp::equalizer::Mode::Graphic31;
    for ms in [100, 500] {
        profile.render.buffer_ms = ms;
        player
            .control("dsp_profile", profile.document().unwrap())
            .unwrap();
        assert_eq!(
            player.snapshot().unwrap()["dsp_configuration"],
            json!({
                "buffer_ms":ms,"requested_rate":96000,"eq_mode":"graphic_31","channels_linked":true
            })
        );
    }
}
