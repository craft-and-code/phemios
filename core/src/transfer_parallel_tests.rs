use super::*;
use std::sync::{
    Barrier,
    atomic::{AtomicUsize, Ordering},
};
#[test]
fn destinations_are_bounded_to_two_and_each_is_run_once() {
    let gate = Barrier::new(2);
    let active = AtomicUsize::new(0);
    let total = AtomicUsize::new(0);
    destinations(4, |_| {
        assert!(active.fetch_add(1, Ordering::SeqCst) < 2);
        gate.wait();
        total.fetch_add(1, Ordering::SeqCst);
        active.fetch_sub(1, Ordering::SeqCst);
        Ok(())
    })
    .unwrap();
    assert_eq!(total.load(Ordering::SeqCst), 4);
}
#[test]
fn a_failure_joins_its_peer_and_refuses_the_next_batch() {
    let total = AtomicUsize::new(0);
    assert!(
        destinations(4, |index| {
            total.fetch_add(1, Ordering::SeqCst);
            if index == 0 {
                Err("refused".into())
            } else {
                Ok(())
            }
        })
        .is_err()
    );
    assert_eq!(total.load(Ordering::SeqCst), 2);
}
