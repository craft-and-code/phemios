use super::Remembered;
use std::cell::Cell;

#[test]
fn a_keychain_read_is_reused_within_the_exact_native_login_only() {
    let mut slot = None;
    let reads = Cell::new(0);
    let load = |ticket: &str, owner: &str| {
        reads.set(reads.get() + 1);
        Ok(Remembered {
            ticket: ticket.to_owned(),
            key: owner.to_owned(),
            grant: None,
            reconnect: false,
            pending_save: false,
        })
    };
    Remembered::read(&mut slot, "ticket", "owner", || load("ticket", "owner"))
        .unwrap()
        .reconnect = true;
    assert!(
        Remembered::read(&mut slot, "ticket", "owner", || load("ticket", "owner"))
            .unwrap()
            .reconnect
    );
    assert_eq!(reads.get(), 1);
    assert!(
        !Remembered::read(&mut slot, "new login", "owner", || load(
            "new login",
            "owner"
        ))
        .unwrap()
        .reconnect
    );
    assert_eq!(reads.get(), 2);
    assert!(
        Remembered::read(&mut slot, "new login", "different owner", || {
            Err("Keychain unavailable".into())
        })
        .is_err()
    );
    assert!(slot.is_none());
}
