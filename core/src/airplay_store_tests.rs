use super::*;
use crate::network::test_support::named_account;
#[test]
fn pairings_are_encrypted_account_scoped_and_never_replaced_after_corruption() {
    let root = std::env::temp_dir().join(format!("phemios-airplay-store-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let store = Store::new(root.clone(), crate::secret_storage_test_support::codec());
    let alice = named_account("http://127.0.0.1:12345".into(), "alice", "user", false);
    let bob = named_account("http://127.0.0.1:12345".into(), "bob", "user", false);
    store.prepare_write().unwrap();
    store
        .set(
            Source::Local,
            &alice,
            "receiver._airplay._tcp.local",
            b"fictional-private-credential",
        )
        .unwrap();
    assert_eq!(
        store
            .get(Source::Local, &alice, "receiver._airplay._tcp.local")
            .unwrap()
            .unwrap(),
        b"fictional-private-credential"
    );
    assert!(
        store
            .get(Source::Local, &bob, "receiver._airplay._tcp.local")
            .unwrap()
            .is_none()
    );
    let owner = private_documents::owner(Source::Local, &alice).unwrap();
    let path = store.document.path(&owner);
    let bytes = std::fs::read(&path).unwrap();
    assert!(Codec::is_sealed(&bytes));
    assert!(!bytes.windows(10).any(|w| w == b"fictional-"));
    assert!(
        store
            .set_admitted(Source::Local, &alice, "another", b"replacement", |_| Err(
                "retired owner".into()
            ))
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), bytes);
    assert!(!path.with_extension("pending").exists());
    let mut broken = bytes.clone();
    *broken.last_mut().unwrap() ^= 1;
    std::fs::write(&path, &broken).unwrap();
    assert!(
        store
            .set(Source::Local, &alice, "another", b"replacement")
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), broken);
    std::fs::write(&path, b"{\"version\":1}").unwrap();
    assert!(
        store
            .get(Source::Local, &alice, "receiver._airplay._tcp.local")
            .is_err()
    );
    std::fs::remove_dir_all(root).unwrap();
}
