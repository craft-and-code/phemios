use super::*;
fn stereo() -> Pcm {
    let pcm = Pcm::default();
    pcm.configure(48000, 6, 16).unwrap();
    pcm
}
#[test]
fn decoded_pcm_is_widened_and_flush_discards_old_audio() {
    let pcm = stereo();
    pcm.native(&[0.25, -0.5, 0.75, 32767. / 32768.], 0).unwrap();
    let mut out = [[0.; 8]; 3];
    assert_eq!(pcm.read(&mut out).unwrap(), 2);
    assert_eq!(&out[0][..2], &[0.25, -0.5]);
    pcm.clear();
    assert_eq!(pcm.read(&mut out).unwrap(), 0);
    pcm.retire();
    assert!(pcm.read(&mut out).is_err());
}
#[test]
fn incomplete_pcm_is_refused() {
    assert!(stereo().native(&[0.], 0).is_err());
}
#[test]
fn future_decoder_timestamps_are_not_played_early() {
    let pcm = stereo();
    pcm.clock(1_000_000);
    pcm.native(&[0.25, -0.5], 9_000_000).unwrap();
    assert_eq!(pcm.read(&mut [[0.; 8]; 1]).unwrap(), 0);
    pcm.clear();
    pcm.native(&[0.25, -0.5], 0).unwrap();
    assert_eq!(pcm.read(&mut [[0.; 8]; 1]).unwrap(), 1);
}
#[test]
fn unconsumed_overflow_and_invalid_remote_frames_fail_closed() {
    let pcm = stereo();
    let format = pcm.format().unwrap().unwrap();
    pcm.enqueue(format, &vec![[0.; 8]; 24000], 0).unwrap();
    assert!(pcm.remote(format, &[[0.; 8]]).is_err());
    for v in [f64::NAN, f64::INFINITY] {
        let mut f = [0.; 8];
        f[0] = v;
        assert!(stereo().remote(format, &[f]).is_err());
    }
    assert!(stereo().remote(format, &vec![[0.; 8]; 513]).is_err());
    let mut nonzero = [0.; 8];
    nonzero[3] = 1.;
    assert!(stereo().remote(format, &[nonzero]).is_err());
}
#[test]
fn pcm64_setup_retains_clock_precision_and_all_speakers_without_guessing_stock_amem() {
    let pcm = Pcm::default();
    let mut data = (&pcm as *const Pcm).cast_mut().cast();
    let (mut rate, mut channels) = (96000, 6);
    let mut metadata = [0u8; 20];
    metadata[..4].copy_from_slice(b"PM64");
    metadata[4..8].copy_from_slice(&0x1067u32.to_ne_bytes());
    metadata[8..12].copy_from_slice(&32u32.to_ne_bytes());
    assert_eq!(
        unsafe {
            setup(
                &mut data,
                metadata.as_mut_ptr().cast(),
                &mut rate,
                &mut channels,
            )
        },
        0
    );
    assert_eq!(&metadata[..4], b"FL64");
    assert_eq!(rate, 96000);
    assert_eq!(channels, 6);
    let format = pcm.format().unwrap().unwrap();
    assert_eq!(format.channel_mask, 0x3f);
    assert_eq!(format.decoded_bits, 32);
    let v = 0.25 + 2_f64.powi(-40);
    pcm.native(&[v, 0.2, 0.5, 0.6, 0.3, 0.4], 0).unwrap();
    let mut out = [[0.; 8]; 1];
    assert_eq!(pcm.read(&mut out).unwrap(), 1);
    assert_eq!(out[0], [v, 0.2, 0.3, 0.4, 0.5, 0.6, 0., 0.]);
    let stock = Pcm::default();
    let mut data = (&stock as *const Pcm).cast_mut().cast();
    let mut four = *b"S16N";
    assert_eq!(
        unsafe {
            setup(
                &mut data,
                four.as_mut_ptr().cast(),
                &mut rate,
                &mut channels,
            )
        },
        -1
    );
    assert!(stock.format().is_err());
}
#[test]
fn an_old_decoder_epoch_cannot_consume_or_relabel_new_format_pcm() {
    let pcm = stereo();
    let old = pcm.format().unwrap().unwrap();
    pcm.configure(96000, 0x1067, 32).unwrap();
    let new = pcm.format().unwrap().unwrap();
    pcm.native(&[0.1, 0.2, 0.5, 0.6, 0.3, 0.4], 0).unwrap();
    let mut output = [[0.; 8]; 1];
    assert_eq!(pcm.read_epoch(old.epoch, &mut output).unwrap(), 0);
    assert_eq!(pcm.read_epoch(new.epoch, &mut output).unwrap(), 1);
    assert_eq!(output[0], [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0., 0.]);
    pcm.remote(old, &[[0.; 8]]).unwrap();
    assert_eq!(pcm.format().unwrap(), Some(new));
}
#[test]
fn decoder_eof_waits_for_source_consumption_and_the_output_acknowledgement() {
    let pcm = stereo();
    let epoch = pcm.format().unwrap().unwrap().epoch;
    pcm.native(&[0.25, -0.5], 0).unwrap();
    let draining = pcm.clone();
    let (done, waiting) = std::sync::mpsc::channel();
    let task = std::thread::spawn(move || done.send(draining.drain()).unwrap());
    let until = Instant::now() + Duration::from_secs(1);
    while pcm.0.0.lock().unwrap().ending != Some(epoch) {
        assert!(Instant::now() < until);
        std::thread::yield_now();
    }
    pcm.drained(epoch).unwrap();
    assert!(!pcm.ending(epoch).unwrap());
    assert!(waiting.try_recv().is_err());
    assert_eq!(pcm.read_epoch(epoch, &mut [[0.; 8]; 1]).unwrap(), 1);
    assert!(pcm.ending(epoch).unwrap());
    assert!(
        waiting.try_recv().is_err(),
        "reading is not an output acknowledgement"
    );
    pcm.drained(epoch).unwrap();
    waiting
        .recv_timeout(Duration::from_secs(1))
        .unwrap()
        .unwrap();
    task.join().unwrap();
}
#[test]
fn an_explicit_transport_boundary_cancels_a_pending_decoder_drain() {
    let pcm = stereo();
    pcm.native(&[0.25, -0.5], 0).unwrap();
    let draining = pcm.clone();
    let task = std::thread::spawn(move || draining.drain());
    let until = Instant::now() + Duration::from_secs(1);
    while pcm.0.0.lock().unwrap().ending.is_none() {
        assert!(Instant::now() < until);
        std::thread::yield_now();
    }
    pcm.clear();
    task.join().unwrap().unwrap();
    assert!(!pcm.ending(pcm.format().unwrap().unwrap().epoch).unwrap());
    assert!(pcm.take_drained().unwrap().is_none());
}

#[test]
fn a_successor_cannot_open_an_output_with_the_previous_native_format() {
    let pcm = stereo();
    let old = pcm.format().unwrap().unwrap();
    pcm.native(&[0.25, -0.5], 0).unwrap();
    pcm.await_frames();
    assert!(pcm.format().unwrap().is_none());
    assert_eq!(pcm.read_epoch(old.epoch, &mut [[0.; 8]; 1]).unwrap(), 0);
    let new = Format {
        sample_rate: 96000,
        channel_mask: 0x3f,
        decoded_bits: 32,
        epoch: old.epoch + 1,
    };
    let frame = [0.125, -0.25, 0.375, -0.5, 0.0625, -0.03125, 0., 0.];
    pcm.remote(new, &[frame]).unwrap();
    assert_eq!(pcm.format().unwrap(), Some(new));
    let mut output = [[0.; 8]; 1];
    assert_eq!(pcm.read_epoch(new.epoch, &mut output).unwrap(), 1);
    assert_eq!(output[0], frame);
}
#[test]
fn a_delayed_old_block_cannot_poison_a_full_successor_pcm_queue() {
    let pcm = stereo();
    let old = pcm.format().unwrap().unwrap();
    pcm.configure(96000, 0x6, 32).unwrap();
    let new = pcm.format().unwrap().unwrap();
    let frame = [0.125, -0.25, 0., 0., 0., 0., 0., 0.];
    pcm.enqueue(new, &vec![frame; 48000], 0).unwrap();
    assert!(pcm.enqueue(old, &[frame], 0).is_ok());
    assert_eq!(pcm.format().unwrap(), Some(new));
    let mut output = [[0.; 8]; 1];
    assert_eq!(pcm.read_epoch(new.epoch, &mut output).unwrap(), 1);
    assert_eq!(output[0], frame);
}

#[test]
fn repeated_format_changes_keep_late_end_and_output_acknowledgements_on_their_epoch() {
    let pcm = Pcm::default();
    let formats = [
        (48000, 0x3, 16),
        (96000, 0x3f, 32),
        (44100, 0x63f, 32),
        (48000, 0x3, 16),
    ];
    let mut old_epoch = 0;
    for (i, (sample_rate, channel_mask, decoded_bits)) in formats.into_iter().enumerate() {
        let format = Format {
            sample_rate,
            channel_mask,
            decoded_bits,
            epoch: i as u64 + 1,
        };
        let mut frame = [0.; 8];
        for (channel, sample) in frame[..format.channels()].iter_mut().enumerate() {
            *sample = (channel + 1) as f64 / 16. + 2_f64.powi(-42);
        }
        pcm.remote(format, &[frame; 7]).unwrap();
        pcm.end(format.epoch).unwrap();
        pcm.end(old_epoch).unwrap();
        pcm.drained(old_epoch).unwrap();
        assert!(pcm.take_drained().unwrap().is_none());
        let mut output = [[0.; 8]; 8];
        assert_eq!(pcm.read_epoch(old_epoch, &mut output).unwrap(), 0);
        assert_eq!(pcm.format().unwrap(), Some(format));
        assert!(!pcm.ending(format.epoch).unwrap());
        assert_eq!(pcm.read_epoch(format.epoch, &mut output).unwrap(), 7);
        assert_eq!(&output[..7], &[frame; 7]);
        assert_eq!(output[7], [0.; 8]);
        assert!(pcm.ending(format.epoch).unwrap());
        pcm.drained(format.epoch).unwrap();
        assert_eq!(pcm.take_drained().unwrap(), Some(format.epoch));
        old_epoch = format.epoch;
    }
}

#[test]
fn a_pause_callback_discards_pending_pcm_without_waiting_for_a_retired_output() {
    for (rate, mask, bits, samples, expected) in [
        (
            96000,
            0x6,
            32,
            vec![0.25 + 2_f64.powi(-40), -0.5],
            [0.25 + 2_f64.powi(-40), -0.5, 0., 0., 0., 0., 0., 0.],
        ),
        (
            48000,
            0x1067,
            32,
            vec![0.1, 0.2, 0.5, 0.6, 0.3, 0.4],
            [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0., 0.],
        ),
    ] {
        let pcm = Pcm::default();
        pcm.configure(rate, mask, bits).unwrap();
        let old = pcm.format().unwrap().unwrap();
        // A decoder block can arrive after the host's preliminary clear but before its pause callback.
        pcm.clear();
        pcm.native(&samples, 0).unwrap();
        let callback = pcm.clone();
        let (done, finished) = std::sync::mpsc::channel();
        let task = std::thread::spawn(move || {
            unsafe { pause((&callback as *const Pcm).cast_mut().cast(), 0) };
            done.send(()).unwrap();
        });
        let immediate = finished.recv_timeout(Duration::from_secs(1));
        // Release the old implementation's wait as well, so a failed assertion leaves no thread behind.
        if immediate.is_err() {
            pcm.clear();
        }
        task.join().unwrap();
        assert!(
            immediate.is_ok(),
            "pause waited for an unavailable output acknowledgement"
        );
        let next = pcm.format().unwrap().unwrap();
        assert_eq!(next.epoch, old.epoch + 1);
        assert_eq!(next.sample_rate, old.sample_rate);
        assert_eq!(next.channel_mask, old.channel_mask);
        assert_eq!(next.decoded_bits, old.decoded_bits);
        assert!(!pcm.ending(next.epoch).unwrap());
        assert!(pcm.take_drained().unwrap().is_none());
        let mut output = [[0.; 8]; 1];
        assert_eq!(pcm.read(&mut output).unwrap(), 0);
        pcm.native(&samples, 0).unwrap();
        assert_eq!(pcm.read_epoch(old.epoch, &mut output).unwrap(), 0);
        assert_eq!(pcm.read_epoch(next.epoch, &mut output).unwrap(), 1);
        assert_eq!(output[0], expected);
    }
}

#[test]
fn a_pause_callback_cancels_an_existing_decoder_drain() {
    let pcm = stereo();
    pcm.native(&[0.25, -0.5], 0).unwrap();
    let draining = pcm.clone();
    let task = std::thread::spawn(move || draining.drain());
    let until = Instant::now() + Duration::from_secs(1);
    while pcm.0.0.lock().unwrap().ending.is_none() {
        assert!(Instant::now() < until);
        std::thread::yield_now();
    }
    let callback = pcm.clone();
    let (done, finished) = std::sync::mpsc::channel();
    let flushing = std::thread::spawn(move || {
        unsafe { pause((&callback as *const Pcm).cast_mut().cast(), 0) };
        done.send(()).unwrap();
    });
    let immediate = finished.recv_timeout(Duration::from_secs(1));
    if immediate.is_err() {
        pcm.clear();
    }
    flushing.join().unwrap();
    task.join().unwrap().unwrap();
    assert!(
        immediate.is_ok(),
        "pause joined the EOF wait instead of cancelling it"
    );
    assert!(pcm.format().is_ok());
    assert!(pcm.take_drained().unwrap().is_none());
}

#[test]
fn a_decoder_transition_flush_still_preserves_pcm_until_output_acknowledgement() {
    let pcm = stereo();
    let epoch = pcm.format().unwrap().unwrap().epoch;
    pcm.native(&[0.25, -0.5], 0).unwrap();
    let callback = pcm.clone();
    let (done, finished) = std::sync::mpsc::channel();
    let task = std::thread::spawn(move || {
        unsafe { flush((&callback as *const Pcm).cast_mut().cast(), 0) };
        done.send(()).unwrap();
    });
    let until = Instant::now() + Duration::from_secs(1);
    while pcm.0.0.lock().unwrap().ending.is_none() {
        assert!(Instant::now() < until);
        std::thread::yield_now();
    }
    assert!(finished.try_recv().is_err());
    let mut output = [[0.; 8]; 1];
    assert_eq!(pcm.read_epoch(epoch, &mut output).unwrap(), 1);
    assert_eq!(output[0], [0.25, -0.5, 0., 0., 0., 0., 0., 0.]);
    assert!(finished.try_recv().is_err());
    pcm.drained(epoch).unwrap();
    finished.recv_timeout(Duration::from_secs(1)).unwrap();
    task.join().unwrap();
    assert!(pcm.format().is_ok());
    assert_eq!(pcm.format().unwrap().unwrap().epoch, epoch + 1);
}
#[test]
fn a_transport_stream_may_deliver_audio_two_seconds_before_it_is_due() {
    let pcm = Pcm::default();
    pcm.clock(0);
    pcm.configure(48_000, 0x6, 32).unwrap();
    let block = vec![0.25; 4_800 * 2];
    for tenth in 0..20 {
        pcm.native(&block, 60_000_000 + tenth * 100_000).unwrap();
    }
    let format = pcm.format().unwrap().unwrap();
    // Early delivery is held, not played early.
    assert_eq!(pcm.read_epoch(format.epoch, &mut [[0.; 8]; 16]).unwrap(), 0);
}
#[test]
fn replacing_a_clip_never_waits_for_audio_nobody_will_read() {
    let pcm = Pcm::default();
    pcm.configure(48_000, 0x6, 32).unwrap();
    pcm.native(&[0.25; 512], 0).unwrap();
    let draining = pcm.clone();
    let decoder = std::thread::spawn(move || draining.drain());
    std::thread::sleep(Duration::from_millis(50));
    let started = Instant::now();
    pcm.replacing(true);
    decoder.join().unwrap().unwrap();
    // A block decoded just before the stop must not bring the wait back.
    pcm.native(&[0.5; 512], 0).unwrap();
    pcm.flush().unwrap();
    assert!(started.elapsed() < Duration::from_secs(1));
    pcm.replacing(false);
    pcm.native(&[0.75; 2], 0).unwrap();
    let mut frames = [[0.; 8]; 4];
    assert_eq!(pcm.read(&mut frames).unwrap(), 1);
    assert_eq!(frames[0][0], 0.75);
}
