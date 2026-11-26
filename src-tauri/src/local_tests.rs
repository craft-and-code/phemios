use phemios_core::local::Engine;
use serde_json::json;
use std::{fs, path::PathBuf};
struct Workspace(PathBuf);
impl Drop for Workspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
#[test]
fn local_named_login_survives_restart_without_restoring_the_technical_administrator() {
    let executable = PathBuf::from(
        std::env::var_os("PHEMIOS_TRANSFER_ENGINE")
            .expect("run tools/check.sh or supply PHEMIOS_TRANSFER_ENGINE"),
    );
    let root = std::env::temp_dir().join(format!("phemios-named-local-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let _workspace = Workspace(root.clone());
    let mut engine = Engine::new(root.clone(), executable.clone());
    let admin = engine.start_managed().unwrap();
    let secret = "Fictional-fixture-password-123";
    assert!(engine.login_account("listener", secret).is_err());
    assert_eq!(engine.status().unwrap()["interactive_login"], false);
    for (username, role) in [("operator", "admin"), ("listener", "user")] {
        admin
            .request(
                "POST",
                "/api/admin/v1/accounts",
                &[],
                Some(&json!({"username":username,"password":secret,"role":role})),
            )
            .unwrap();
    }
    let listener = engine.login_account("listener", secret).unwrap();
    assert_eq!(listener.account()["account"]["username"], "listener");
    assert_eq!(listener.account()["account"]["role"], "user");
    assert!(
        listener
            .request("GET", "/api/admin/v1/accounts", &[], None)
            .is_err()
    );
    assert!(engine.start_managed().is_err());
    assert!(
        !fs::read_to_string(root.join("desktop.json"))
            .unwrap()
            .contains(secret)
    );
    engine.stop().unwrap();
    // Stop releases the desktop lease asynchronously; wait for this fixture's listener to retire.
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    while admin
        .request("GET", "/api/auth/v1/session", &[], None)
        .is_ok()
    {
        assert!(std::time::Instant::now() < deadline);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    let mut restored = Engine::new(root, executable);
    assert!(restored.start_managed().is_err());
    assert!(
        restored
            .login_account("operator", "wrong-password")
            .is_err()
    );
    let operator = restored.login_account("operator", secret).unwrap();
    assert_eq!(operator.account()["account"]["role"], "admin");
    assert!(
        operator
            .request("GET", "/api/admin/v1/accounts", &[], None)
            .unwrap()
            .as_array()
            .unwrap()
            .len()
            >= 3
    );
    restored.stop().unwrap();
}
