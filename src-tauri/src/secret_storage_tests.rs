//! Master-key lifecycle fixtures never access a real platform credential service.
use super::*;
use std::cell::{Cell, RefCell};
struct Folder(PathBuf);
impl Folder {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "phemios-master-key-{}-{}",
            std::process::id(),
            secret_storage::namespace(secret_storage::generate_key().unwrap())
        ));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
#[test]
fn a_previously_initialized_vault_cannot_be_replaced_when_it_is_locked_or_missing() {
    let root = Folder::new();
    let stored = RefCell::new(None);
    let writes = Cell::new(0);
    let cached = Mutex::new(None);
    let key = retained_key(
        &root.0,
        &cached,
        true,
        || Ok(*stored.borrow()),
        |key| {
            stored.replace(Some(*key));
            writes.set(writes.get() + 1);
            Ok(())
        },
    )
    .unwrap();
    assert_eq!(*stored.borrow(), Some(key));
    assert!(root.0.join("secret-key.initialized").is_file());
    assert!(!root.0.join("secret-key.pending").exists());
    assert_eq!(
        std::fs::read(root.0.join("secret-key.initialized")).unwrap(),
        b""
    );
    stored.replace(None);
    let fresh_process = Mutex::new(None);
    assert!(
        retained_key(
            &root.0,
            &fresh_process,
            true,
            || Ok(None),
            |_| {
                writes.set(writes.get() + 1);
                Ok(())
            }
        )
        .is_err()
    );
    assert_eq!(writes.get(), 1);
    assert!(!root.0.join("secret-key.pending").exists());
}
#[test]
fn ambiguous_vault_publication_keeps_its_creation_gate_and_recovers_only_the_same_key() {
    let root = Folder::new();
    let stored = RefCell::new(None);
    let cached = Mutex::new(None);
    assert!(
        retained_key(
            &root.0,
            &cached,
            true,
            || Ok(*stored.borrow()),
            |key| {
                stored.replace(Some(*key));
                Err("fixture ambiguous publication".into())
            }
        )
        .is_err()
    );
    assert!(root.0.join("secret-key.pending").is_file());
    let expected = stored.borrow().unwrap();
    let key = retained_key(
        &root.0,
        &cached,
        true,
        || Ok(*stored.borrow()),
        |_| panic!("must not replace a published key"),
    )
    .unwrap();
    assert_eq!(key, expected);
    let opening = Mutex::new(None);
    assert!(
        retained_key(
            &root.0,
            &opening,
            false,
            || Ok(None),
            |_| panic!("opening must never create a key")
        )
        .is_err()
    );
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
#[test]
fn vault_namespaces_preserve_non_unicode_native_paths() {
    use std::os::unix::ffi::OsStringExt;
    let left = PathBuf::from(std::ffi::OsString::from_vec(b"/fixture/\xff".to_vec()));
    let right = PathBuf::from(std::ffi::OsString::from_vec(b"/fixture/\xfe".to_vec()));
    assert_eq!(left.to_string_lossy(), right.to_string_lossy());
    assert_ne!(
        NativeKeys::new(left).namespace,
        NativeKeys::new(right).namespace
    );
}
