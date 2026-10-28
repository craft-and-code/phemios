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
