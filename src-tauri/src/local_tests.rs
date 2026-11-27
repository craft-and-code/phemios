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

#[test]
fn default_administrator_initialization_retains_ownership_preferences_and_restart_access() {
    let executable =
        PathBuf::from(std::env::var_os("PHEMIOS_TRANSFER_ENGINE").expect("test engine"));
    let root =
        std::env::temp_dir().join(format!("phemios-initialize-local-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let _workspace = Workspace(root.clone());
    let mut engine = Engine::new(root.clone(), executable.clone());
    let original = engine.start_managed().unwrap();
    assert_eq!(original.account()["account"]["id"], "local");
    let previous_config = fs::read(root.join("desktop.json")).unwrap();
    original.request("PATCH", "/api/me/v1/preferences", &[],
        Some(&json!({"values":{"phemios.account-name.v1":"Retained name","phemios.duration":true}}))).unwrap();
    let personal = fs::read(root.join("engine/user.json")).unwrap();
    assert!(
        engine
            .initialize_account(&original, "operator", "short")
            .is_err()
    );
    assert_eq!(engine.status().unwrap()["interactive_login"], false);
    assert!(
        original
            .request("GET", "/api/auth/v1/session", &[], None)
            .is_ok()
    );
    let secret = "Fictional-initialization-password-123";
    let operator = engine
        .initialize_account(&original, "operator", secret)
        .unwrap();
    assert_eq!(operator.account()["account"]["id"], "local");
    assert_eq!(operator.account()["account"]["username"], "operator");
    assert!(engine.start_managed().is_err());
    assert!(
        original
            .request("GET", "/api/auth/v1/session", &[], None)
            .is_err()
    );
    let config: serde_json::Value =
        serde_json::from_slice(&fs::read(root.join("desktop.json")).unwrap()).unwrap();
    assert!(config.get("password").is_none());
    assert!(!config.to_string().contains(secret));
    assert_eq!(fs::read(root.join("engine/user.json")).unwrap(), personal);
    operator
        .request(
            "POST",
            "/api/admin/v1/accounts",
            &[],
            Some(&json!({"username":"listener","password":secret,"role":"user"})),
        )
        .unwrap();
    operator
        .request("DELETE", "/api/auth/v1/session", &[], None)
        .unwrap();
    engine.stop().unwrap();
    let address = original.account()["server"]
        .as_str()
        .unwrap()
        .trim_start_matches("https://")
        .to_owned();
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    while std::net::TcpStream::connect(&address).is_ok() {
        assert!(std::time::Instant::now() < deadline);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    // Simulate a crash after credential publication and before desktop-config cleanup.
    fs::write(root.join("desktop.json"), previous_config).unwrap();
    let mut restarted = Engine::new(root.clone(), executable);
    let failure = restarted
        .start_managed()
        .err()
        .expect("personal login required");
    assert!(failure.contains("mot de passe"), "{failure}");
    let cleaned: serde_json::Value =
        serde_json::from_slice(&fs::read(root.join("desktop.json")).unwrap()).unwrap();
    assert_eq!(cleaned["interactive_login"], true);
    assert!(cleaned.get("password").is_none());
    assert!(
        restarted
            .login_account("operator", "wrong password")
            .is_err()
    );
    let operator = restarted.login_account("operator", secret).unwrap();
    assert_eq!(operator.account()["account"]["id"], "local");
    let preferences = operator
        .request("GET", "/api/me/v1/preferences", &[], None)
        .unwrap();
    assert_eq!(
        preferences["values"]["phemios.account-name.v1"],
        "Retained name"
    );
    assert_eq!(fs::read(root.join("engine/user.json")).unwrap(), personal);
    let listener = restarted.login_account("listener", secret).unwrap();
    assert_ne!(listener.account()["account"]["id"], "local");
    assert_eq!(
        listener
            .request("GET", "/api/me/v1/preferences", &[], None)
            .unwrap()["values"],
        json!({})
    );
    restarted.stop().unwrap();
}

#[test]
fn interrupted_desktop_configuration_publication_recovers_the_chosen_administrator() {
    let executable =
        PathBuf::from(std::env::var_os("PHEMIOS_TRANSFER_ENGINE").expect("test engine"));
    let root = std::env::temp_dir().join(format!(
        "phemios-initialize-failed-save-{}",
        std::process::id()
    ));
    fs::create_dir(&root).unwrap();
    let _workspace = Workspace(root.clone());
    let mut engine = Engine::new(root.clone(), executable.clone());
    let original = engine.start_managed().unwrap();
    let secret = "Fictional-initialization-password-456";
    fs::write(root.join("desktop.pending"), b"busy").unwrap();
    assert!(
        engine
            .initialize_account(&original, "operator", secret)
            .is_err()
    );
    fs::remove_file(root.join("desktop.pending")).unwrap();
    let address = original.account()["server"]
        .as_str()
        .unwrap()
        .trim_start_matches("https://")
        .to_owned();
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    while std::net::TcpStream::connect(&address).is_ok() {
        assert!(std::time::Instant::now() < deadline);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    let mut restarted = Engine::new(root.clone(), executable);
    assert!(restarted.start_managed().is_err());
    let operator = restarted.login_account("operator", secret).unwrap();
    assert_eq!(operator.account()["account"]["id"], "local");
    let config: serde_json::Value =
        serde_json::from_slice(&fs::read(root.join("desktop.json")).unwrap()).unwrap();
    assert!(config.get("password").is_none());
    restarted.stop().unwrap();
}

#[test]
fn interactive_startup_never_recreates_a_missing_account_store() {
    let executable =
        PathBuf::from(std::env::var_os("PHEMIOS_TRANSFER_ENGINE").expect("test engine"));
    let root = std::env::temp_dir().join(format!(
        "phemios-interactive-no-accounts-{}",
        std::process::id()
    ));
    fs::create_dir(&root).unwrap();
    let _workspace = Workspace(root.clone());
    let mut engine = Engine::new(root.clone(), executable);
    engine.stop().unwrap();
    let path = root.join("desktop.json");
    let mut config: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    config["interactive_login"] = true.into();
    fs::write(&path, config.to_string()).unwrap();
    assert!(
        engine
            .login_account("operator", "Fictional-initialization-password-789")
            .is_err()
    );
    assert!(!root.join("engine/accounts.json").exists());
    let retained: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    assert!(retained.get("password").is_none());
}
