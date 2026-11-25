use super::*;
#[test]
fn original_transports_and_replaced_outputs_cannot_change_endpoint_volume() {
    assert!(admit(true, "playing", "coreaudio:one", "coreaudio:one").is_err());
    assert!(admit(false, "playing", "coreaudio:one", "coreaudio:two").is_err());
    assert!(admit(false, "idle", "", "@hqplayer").is_err());
    admit(false, "playing", "coreaudio:one", "coreaudio:one").unwrap();
    admit(false, "idle", "", "coreaudio:two").unwrap();
}

#[test]
fn retired_original_policy_does_not_disable_an_idle_pcm_endpoint() {
    let player = Player::default();
    update(&player.state, |s| s.policy = Policy::Dop).unwrap();
    assert!(!player.original_active().unwrap());
    assert!(
        admit(
            player.original_active().unwrap(),
            "idle",
            "",
            "coreaudio:one"
        )
        .is_ok()
    );
}
