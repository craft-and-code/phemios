use super::*;
#[test]
fn native_impulse_admission_is_bounded_and_a_retired_dialog_cannot_replace_the_profile() {
    let player = Player::default();
    let first = player.begin_impulse().unwrap();
    let second = player.begin_impulse().unwrap();
    assert_ne!(first, second);
    let unique = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!(
        "phemios-impulse-{}-{unique}.wav",
        std::process::id()
    ));
    struct Owned(std::path::PathBuf);
    impl Drop for Owned {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }
    let owned = Owned(path);
    let mut bytes = b"RIFF".to_vec();
    bytes.extend_from_slice(&44_u32.to_le_bytes());
    bytes.extend_from_slice(b"WAVEfmt ");
    bytes.extend_from_slice(&16_u32.to_le_bytes());
    bytes.extend_from_slice(&3_u16.to_le_bytes());
    bytes.extend_from_slice(&1_u16.to_le_bytes());
    bytes.extend_from_slice(&48000_u32.to_le_bytes());
    bytes.extend_from_slice(&384000_u32.to_le_bytes());
    bytes.extend_from_slice(&8_u16.to_le_bytes());
    bytes.extend_from_slice(&64_u16.to_le_bytes());
    bytes.extend_from_slice(b"data");
    bytes.extend_from_slice(&8_u32.to_le_bytes());
    bytes.extend_from_slice(&0.5_f64.to_le_bytes());
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&owned.0)
        .unwrap();
    file.write_all(&bytes).unwrap();
    drop(file);
    assert!(player.import_impulse_at(&owned.0, first).is_err());
    assert!(player.snapshot().unwrap()["convolution"].is_null());
    let snapshot = player.import_impulse_at(&owned.0, second).unwrap();
    assert_eq!(snapshot["convolution"]["frames"], 1);
    assert_eq!(snapshot["convolution"]["sample_rate"], 48000);
    let pending = player.begin_impulse().unwrap();
    player.clear().unwrap();
    assert!(player.import_impulse_at(&owned.0, pending).is_err());
    player
        .control("convolution_clear", serde_json::Value::Null)
        .unwrap();
    assert!(player.snapshot().unwrap()["convolution"].is_null());
}
