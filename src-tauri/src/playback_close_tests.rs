use super::*;
#[test]
fn a_stale_or_absent_close_ack_cannot_authorize_a_later_exit() {
    let close = Close::default();
    assert!(!close.complete(0));
    close.pending.store(7, Ordering::SeqCst);
    assert!(!close.complete(6));
    assert_eq!(close.pending.load(Ordering::SeqCst), 7);
    assert!(!close.allowed.load(Ordering::SeqCst));
    assert!(close.complete(7));
    assert!(close.allowed.load(Ordering::SeqCst));
    assert!(!close.complete(7));
}
