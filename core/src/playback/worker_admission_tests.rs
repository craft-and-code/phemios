use super::*;
#[test]
fn late_start_admission_is_checked_while_holding_the_halt_boundary() {
    let slot = Mutex::new(Some(7));
    let result = lock(&slot, || {
        assert!(
            slot.try_lock().is_err(),
            "capture can otherwise finish Halt before this launch owns the worker"
        );
        Err("capture active".into())
    });
    assert!(result.is_err());
    assert_eq!(*slot.lock().unwrap(), Some(7));
}
