use super::*;
fn owner() -> Owner {
    let (client, _) = crate::account_test_support::sessions();
    Owner {
        source: Source::Local,
        session: Arc::new(Mutex::new(Some(client.clone()))),
        client,
        generation: Arc::new(AtomicU64::new(7)),
        ticket: "7".into(),
    }
}
fn pending(owner: Owner) -> Pending {
    Pending {
        ticket: "a".repeat(32),
        receiver: Receiver {
            identity: "test._airplay._tcp.local".into(),
            name: "Test".into(),
            endpoint: "192.168.1.20:7000".into(),
        },
        owner,
        cancelled: Arc::new(AtomicBool::new(false)),
        at: Instant::now(),
        pairing: None,
        credentials: None,
    }
}
#[test]
fn a_receiver_grant_requires_the_exact_live_account_ticket_source_and_lease() {
    let owner = owner();
    let mut selection = Selection {
        pending: Some(pending(owner.clone())),
        ..Selection::default()
    };
    assert!(current(&mut selection, &"a".repeat(32), &owner).is_ok());
    assert!(current(&mut selection, &"b".repeat(32), &owner).is_err());
    let mut other = owner.clone();
    other.source = Source::Server;
    assert!(current(&mut selection, &"a".repeat(32), &other).is_err());
    selection.pending.as_mut().unwrap().at = Instant::now() - Duration::from_secs(121);
    assert!(current(&mut selection, &"a".repeat(32), &owner).is_err());
    selection.pending.as_mut().unwrap().at = Instant::now();
    crate::sessions::invalidate(&owner.session, &owner.generation).unwrap();
    assert!(current(&mut selection, &"a".repeat(32), &owner).is_err());
}
#[test]
fn replacing_or_retiring_an_association_cancels_its_pending_network_exchange() {
    let owner = owner();
    let old = pending(owner.clone());
    let cancellation = old.cancelled.clone();
    let mut selection = Selection {
        pending: Some(old),
        ..Selection::default()
    };
    selection.pending = Some(pending(owner));
    assert!(cancellation.load(Ordering::Acquire));
    let cancellation = selection.pending.as_ref().unwrap().cancelled.clone();
    selection.pending = None;
    assert!(cancellation.load(Ordering::Acquire));
}

#[test]
fn a_verified_receiver_cannot_admit_pcm_captured_for_a_different_source_or_login() {
    let mut receiver = owner();
    let (client, replacement) = crate::account_test_support::sessions();
    receiver.client = client.clone();
    *receiver.session.lock().unwrap() = Some(client);
    assert!(
        receiver
            .matches_pcm(Source::Local, "7", &receiver.client)
            .is_ok()
    );
    assert!(
        receiver
            .matches_pcm(Source::Server, "7", &receiver.client)
            .is_err()
    );
    assert!(
        receiver
            .matches_pcm(Source::Local, "8", &receiver.client)
            .is_err()
    );
    assert!(
        receiver
            .matches_pcm(Source::Local, "7", &replacement)
            .is_err()
    );
    crate::sessions::invalidate(&receiver.session, &receiver.generation).unwrap();
    assert!(
        receiver
            .matches_pcm(Source::Local, "7", &receiver.client)
            .is_err()
    );
}
