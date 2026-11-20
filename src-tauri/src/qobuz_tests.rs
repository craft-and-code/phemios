use super::*;
use std::os::unix::fs::OpenOptionsExt;

#[test]
fn operator_credentials_are_read_together_without_executing_the_file() {
    let config = parse_settings("# private application\nPHEMIOS_QOBUZ_APP_ID=123456789\nPHEMIOS_QOBUZ_PRIVATE_KEY=0123456789abcdef0123456789abcdef\n").unwrap();
    assert_eq!(config.app_id, "123456789");
    assert!(parse_settings("PHEMIOS_QOBUZ_APP_ID=123456789").is_err());
    assert!(parse_settings("PHEMIOS_QOBUZ_APP_ID=123456789\nPHEMIOS_QOBUZ_APP_ID=123456789\nPHEMIOS_QOBUZ_PRIVATE_KEY=0123456789abcdef0123456789abcdef").is_err());
    assert!(
        parse_settings("PHEMIOS_QOBUZ_APP_ID=123456789\nPHEMIOS_QOBUZ_PRIVATE_KEY=$(echo invalid)")
            .is_err()
    );
}

#[test]
fn missing_settings_are_distinct_from_a_public_or_oversized_secret_file() {
    let root = std::env::temp_dir().join(format!("phemios-qobuz-bridge-{}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    let file = root.join("qobuz.env");
    assert!(read_settings(&file).unwrap().is_none());
    let settings = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(&file)
        .unwrap();
    settings.set_len(4097).unwrap();
    assert!(read_settings(&file).is_err());
    settings.set_len(0).unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o644)).unwrap();
    assert_eq!(read_settings(&file).err().as_deref(), Some(PRIVATE_CONFIG));
    let linked = root.join("link");
    std::os::unix::fs::symlink(&file, &linked).unwrap();
    assert_eq!(
        read_settings(&linked).err().as_deref(),
        Some(PRIVATE_CONFIG)
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_cancel_targets_only_the_requested_attempt() {
    let pending = Connections::default();
    let cancelled = pending.begin(10, "account-a").unwrap();
    assert!(pending.begin(11, "account-b").is_err());
    pending.cancel(11).unwrap();
    assert!(!cancelled.load(Ordering::Acquire));
    pending.cancel(10).unwrap();
    assert!(cancelled.load(Ordering::Acquire));
    assert!(
        pending
            .finish(|| panic!("cancelled credential must never be published"))
            .is_err()
    );
    assert!(pending.begin(10, "account-b").is_ok());
}
