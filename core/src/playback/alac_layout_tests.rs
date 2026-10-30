use super::*;
#[test]
fn alac_assumption_is_default_off_persists_for_future_visits_and_rejects_malformed_controls() {
    let player = Player::default();
    assert_eq!(player.snapshot().unwrap()["assume_alac_layout"], false);
    player.control("assume_alac_layout", json!(true)).unwrap();
    player.state.lock().unwrap().clear_selection();
    assert_eq!(player.snapshot().unwrap()["assume_alac_layout"], true);
    for value in [Value::Null, json!("true"), json!(1), json!({}), json!([])] {
        assert!(player.control("assume_alac_layout", value).is_err());
        assert_eq!(player.snapshot().unwrap()["assume_alac_layout"], true);
    }
    player.control("assume_alac_layout", json!(false)).unwrap();
    assert_eq!(player.snapshot().unwrap()["assume_alac_layout"], false);
}

#[test]
fn dsd_pcm_clock_defaults_to_88200_retains_choices_and_refuses_invalid_controls() {
    let player = Player::default();
    assert_eq!(player.snapshot().unwrap()["dsd_pcm_rate"], 88200);
    for rate in [88200, 176400, 352800] {
        player.control("dsd_pcm_rate", json!(rate)).unwrap();
        player.state.lock().unwrap().clear_selection();
        assert_eq!(player.snapshot().unwrap()["dsd_pcm_rate"], rate);
    }
    for value in [
        Value::Null,
        json!("176400"),
        json!(176400.0),
        json!(192000),
        json!(-1),
        json!([]),
    ] {
        assert!(player.control("dsd_pcm_rate", value).is_err());
        assert_eq!(player.snapshot().unwrap()["dsd_pcm_rate"], 352800);
    }
}
