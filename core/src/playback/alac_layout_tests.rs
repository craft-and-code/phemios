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
