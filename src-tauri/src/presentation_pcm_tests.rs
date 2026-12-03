use super::*;
use phemios_core::federation::Source;
#[test]
fn native_reads_stop_at_logout_replacement_source_switch_and_retirement() {
    let (first, second) = crate::account_test_support::sessions();
    for replacement in [None, Some(second)] {
        let player = Arc::new(Player::default());
        let lease = player
            .begin_airplay_pcm(first.clone(), "local:7".into())
            .unwrap();
        let session = Arc::new(Mutex::new(Some(first.clone())));
        let generation = Arc::new(AtomicU64::new(7));
        let selection = Arc::new(Mutex::new(Source::Local));
        let input = Arc::new(Input {
            lease,
            player,
            closed: AtomicBool::new(false),
            format: Mutex::new(None),
            owner: Mutex::new(Some(Owner {
                source: Source::Local,
                media: false,
                selection: selection.clone(),
                session: session.clone(),
                generation: generation.clone(),
                ticket: "7".into(),
                client: first.clone(),
            })),
        });
        let context = Box::into_raw(Box::new(input.clone())).cast();
        let mut info = Info::default();
        let mut error = [0_i8; 512];
        assert!(read(
            context,
            std::ptr::null_mut(),
            0,
            &mut info,
            error.as_mut_ptr(),
            error.len()
        ));
        *selection.lock().unwrap() = Source::Server;
        assert!(!read(
            context,
            std::ptr::null_mut(),
            0,
            &mut info,
            error.as_mut_ptr(),
            error.len()
        ));
        *selection.lock().unwrap() = Source::Local;
        *session.lock().unwrap() = replacement;
        generation.store(8, Ordering::SeqCst);
        assert!(!read(
            context,
            std::ptr::null_mut(),
            0,
            &mut info,
            error.as_mut_ptr(),
            error.len()
        ));
        release(context);
        assert!(input.closed.load(Ordering::Acquire));
        assert!(input.lease.format().is_err());
        assert!(input.owner.lock().unwrap().is_none());
        assert_ne!(error[0], 0);
    }
}

#[test]
fn cast_and_airplay_keep_separate_precision_choices_on_the_same_owned_pcm_contract() {
    use phemios_core::airplay_pcm::Target;
    let (client, _) = crate::account_test_support::sessions();
    for target in [Target::AirPlay, Target::Chromecast] {
        let player = Player::default();
        let lease = player
            .begin_presentation_pcm(client.clone(), "local:7".into(), target)
            .unwrap();
        assert!(
            player
                .begin_presentation_pcm(client.clone(), "local:7".into(), target)
                .is_err()
        );
        lease.close();
        assert!(
            player
                .begin_presentation_pcm(client.clone(), "local:7".into(), target)
                .is_ok()
        );
    }
}
