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
