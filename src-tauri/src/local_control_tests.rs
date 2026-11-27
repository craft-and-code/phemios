use super::*;
#[test]
fn stale_unlisten_retains_the_current_player_registration_and_matching_close_retires_it() {
    let root =
        std::env::temp_dir().join(format!("phemios-control-lifetime-{}", std::process::id()));
    let path = root.join("player.json");
    let registry = Control::default();
    registry.registration.store(2, Ordering::SeqCst);
    let server = Server::start(
        path.clone(),
        root.join("catalogue"),
        Arc::new(|_| Ok(serde_json::json!({"status":"idle"}))),
    )
    .unwrap();
    *registry.server.lock().unwrap() = Some((2, server));
    let descriptor = std::fs::read(&path).unwrap();
    registry.retire(1).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), descriptor);
    assert_eq!(registry.registration.load(Ordering::SeqCst), 2);
    registry.retire(2).unwrap();
    assert!(!path.exists());
    assert!(registry.server.lock().unwrap().is_none());
    std::fs::remove_dir_all(root).unwrap();
}
