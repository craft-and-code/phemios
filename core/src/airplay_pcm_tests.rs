use super::*;
fn format() -> Format {
    Format {
        rate: 96000,
        channels: 8,
        mask: 0x63f,
        bits: 32,
    }
}
#[test]
fn native_output_words_and_all_speakers_survive_the_owned_bus() {
    let receiver = Lease::isolated();
    let mut sender = Sender::new(receiver.0.clone(), 8);
    assert_eq!(receiver.format().unwrap(), None);
    sender.admit(format()).unwrap();
    let expected = [0x10000001, -0x10000003, i32::MIN, i32::MAX, 1, -1, 17, -19];
    sender.write(&[expected; 7]).unwrap();
    let mut frames = [[0; 8]; 8];
    assert_eq!(receiver.read(&mut frames).unwrap().frames, 7);
    assert_eq!(&frames[..7], &[expected; 7]);
    assert_eq!(receiver.format().unwrap(), Some(format()));
}
#[test]
fn format_changes_never_become_silent_rate_conversion_or_downmix() {
    for next in [
        Format {
            rate: 48000,
            ..format()
        },
        Format {
            channels: 2,
            mask: 3,
            ..format()
        },
        Format {
            channels: 6,
            mask: 0x3f,
            ..format()
        },
    ] {
        let receiver = Lease::for_target(Target::Chromecast);
        let mut old = Sender::new(receiver.0.clone(), 8);
        old.admit(format()).unwrap();
        let mut new = Sender::new(receiver.0.clone(), 8);
        assert!(new.admit(next).is_err());
        assert!(receiver.format().is_err());
        assert!(receiver.read(&mut [[0; 8]; 1]).is_err());
    }
}
#[test]
fn successor_seek_and_owner_retirement_cannot_publish_old_audio() {
    let receiver = Lease::isolated();
    let mut old = Sender::new(receiver.0.clone(), 2);
    old.admit(format()).unwrap();
    old.write(&[[1; 8]]).unwrap();
    let mut new = Sender::new(receiver.0.clone(), 2);
    new.admit(format()).unwrap();
    new.write(&[[2; 8]]).unwrap();
    assert!(old.write(&[[3; 8]]).is_err());
    let mut frames = [[0; 8]; 2];
    assert_eq!(receiver.read(&mut frames).unwrap().frames, 1);
    assert_eq!(frames[0], [2; 8]);
    drop(receiver);
    assert!(new.write(&[[4; 8]]).is_err());
}
#[test]
fn slow_consumption_is_bounded_and_explicit_without_partial_audio() {
    let receiver = Lease::isolated();
    let mut sender = Sender::new(receiver.0.clone(), 2);
    sender.admit(format()).unwrap();
    assert!(sender.write(&[[1; 8]; 3]).is_err());
    assert!(receiver.read(&mut [[0; 8]; 2]).is_err());
}

#[test]
fn airplay_waits_for_room_and_preserves_every_queued_word() {
    let receiver = Lease::isolated();
    let mut sender = Sender::new(receiver.0.clone(), 2);
    sender.admit(format()).unwrap();
    sender.write(&[[17; 8], [23; 8]]).unwrap();
    std::thread::scope(|scope| {
        let stopping = AtomicBool::new(false);
        let pending = scope.spawn(move || sender.write_clocked(&[[29; 8]], &stopping));
        std::thread::sleep(Duration::from_millis(20));
        let mut frames = [[0; 8]; 2];
        assert_eq!(receiver.read(&mut frames).unwrap().frames, 2);
        assert_eq!(frames, [[17; 8], [23; 8]]);
        assert!(pending.join().unwrap().is_ok());
    });
    let mut last = [[0; 8]; 1];
    let read = receiver.read(&mut last).unwrap();
    assert_eq!((read.position, read.frames, last[0]), (2, 1, [29; 8]));
}

#[test]
fn repeated_admission_retains_queued_audio_and_closed_routes_are_not_reused() {
    let route = Arc::new(Mutex::new(None));
    let receiver = Lease::begin(&route).unwrap();
    let mut sender = Sender::new(current(&route).unwrap(), 2);
    sender.admit(format()).unwrap();
    sender.write(&[[7; 8]]).unwrap();
    sender.admit(format()).unwrap();
    assert_eq!(receiver.read(&mut [[0; 8]; 2]).unwrap().frames, 1);
    assert!(Lease::begin(&route).is_err());
    receiver.close();
    assert!(current(&route).is_none());
    let next = Lease::begin(&route).unwrap();
    drop(receiver);
    assert!(current(&route).is_some());
    assert!(next.format().unwrap().is_none());
}

#[test]
fn only_the_exact_account_and_native_media_ticket_can_publish_to_a_route() {
    let route = Arc::new(Mutex::new(None));
    let owner = crate::network::test_support::client("http://127.0.0.1:12340".into());
    let stranger = crate::network::test_support::client("http://127.0.0.1:12341".into());
    let lease =
        Lease::begin_owned(&route, owner.clone(), "local:7".into(), Target::AirPlay).unwrap();
    let destination = current(&route).unwrap();
    assert!(
        destination
            .admit_client(&crate::network::test_support::replacement_session(&owner))
            .is_err()
    );
    destination.admit_client(&owner).unwrap();
    destination.admit_scope("local:7").unwrap();
    assert!(destination.admit_client(&stranger).is_err());
    assert!(destination.admit_scope("local:8").is_err());
    assert!(destination.admit_scope("server:7").is_err());
    lease.close();
    assert!(lease.read(&mut [[0; 8]; 1]).is_err());
}

#[test]
fn airplay_format_epochs_can_change_without_replacing_the_owned_destination() {
    let receiver = Lease::isolated();
    let first = Format {
        rate: 44100,
        channels: 2,
        mask: 3,
        bits: 32,
    };
    let next = Format {
        rate: 96000,
        channels: 6,
        mask: 0x3f,
        bits: 32,
    };
    let mut old = Sender::new(receiver.0.clone(), 8);
    old.admit(first).unwrap();
    old.write(&[[17; 8]]).unwrap();
    assert_eq!(receiver.read(&mut [[0; 8]; 8]).unwrap().frames, 1);
    let mut successor = Sender::new(receiver.0.clone(), 8);
    successor
        .admit(next)
        .expect("an owned AirPlay encoder must be able to start a new format epoch");
    successor.write(&[[29; 8]]).unwrap();
    assert!(old.write(&[[31; 8]]).is_err());
    let mut frames = [[7; 8]; 8];
    let changed = receiver.read_format(&mut frames, Some(first)).unwrap();
    assert_eq!(
        changed.frames, 0,
        "an old encoder cannot consume the new format's words"
    );
    assert_eq!(changed.format, Some(next));
    assert_eq!(frames, [[7; 8]; 8]);
    assert_eq!(
        receiver
            .read_format(&mut frames, Some(next))
            .unwrap()
            .frames,
        1
    );
    assert_eq!(frames[0], [29; 8]);
    assert_eq!(receiver.format().unwrap(), Some(next));
}
