use super::*;
#[test]
fn native_pcm_ignores_the_mac_device_and_preserves_source_words_clock_and_speakers() {
    for (rate, channels, mask) in [
        (44100, 1, 1),
        (44100, 2, 3),
        (96000, 6, 0x3f),
        (192000, 8, 0x63f),
    ] {
        let signals = Arc::new(Signals::default());
        let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
        signals.volume.store(1_f64.to_bits(), Ordering::Release);
        signals.ramp_ms.store(0, Ordering::Release);
        let mut output = Output::open_speakers(
            "no-such-local-device",
            signals.clone(),
            Some(rate),
            Default::default(),
            channels,
            false,
            24,
            false,
        )
        .unwrap();
        assert_eq!(output.rate, rate);
        assert_eq!(output.channels, usize::from(channels.max(2)));
        assert_eq!(output.sample_bits, 32);
        assert!(
            lease.format().unwrap().is_none(),
            "a provisional stereo voice must not lock the HLS format"
        );
        let expected: Vec<[i32; 8]> = (0..rate / 100)
            .map(|f| {
                let mut frame = [0; 8];
                for (c, word) in frame[..usize::from(channels)].iter_mut().enumerate() {
                    let edges = [i32::MIN, i32::MAX, 1, -1, 0, 0x7fff_ff00, -0x7fff_ff00, 257];
                    *word = if f < edges.len() as u32 {
                        edges[(f as usize + c) % edges.len()]
                    } else {
                        (c as i32 + 1) * 0x1000001 + f as i32 * 19
                    };
                }
                frame
            })
            .collect();
        for frame in &expected {
            output
                .producer
                .push(frame.map(|v| f64::from(v) / 2147483648.))
                .unwrap();
        }
        output.finish();
        output.processed_pcm();
        output
            .admit_presentation(aede_audio::dsp::ChannelLayout::Mask(mask))
            .unwrap();
        signals.paused.store(false, Ordering::Release);
        let deadline = Instant::now() + Duration::from_secs(2);
        let mut actual = Vec::new();
        let mut block = [[0; 8]; 8192];
        while output.consumed.load(Ordering::Acquire) < expected.len() as u64
            || actual.len() < expected.len()
        {
            let read = lease.read(&mut block).unwrap();
            actual.extend_from_slice(&block[..read.frames]);
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(1));
        }
        output.freeze().unwrap();
        assert_eq!(
            lease.format().unwrap(),
            Some(crate::airplay_pcm::Format {
                rate,
                channels,
                mask,
                bits: 32,
            })
        );
        assert_eq!(&actual[..expected.len()], expected);
    }
}
#[test]
fn closed_or_unknown_clock_destinations_cannot_fall_back_to_the_local_device() {
    let signals = Arc::new(Signals::default());
    let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
    assert!(Output::open_preferred("no-such-local-device", signals.clone(), None).is_err());
    lease.close();
    assert!(Output::open_preferred("no-such-local-device", signals, Some(48000)).is_err());
}

#[test]
fn an_owned_output_quiesces_normally_after_remote_retirement() {
    let signals = Arc::new(Signals::default());
    let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
    let output =
        Output::open_preferred("not-a-local-device", signals.clone(), Some(44100)).unwrap();
    output
        .admit_presentation(aede_audio::dsp::ChannelLayout::STEREO)
        .unwrap();
    std::thread::sleep(Duration::from_millis(20));
    lease.close();
    std::thread::sleep(Duration::from_millis(20));
    output.freeze().unwrap();
    assert!(!output.failed.load(Ordering::Acquire));
}
#[test]
fn next_tracks_cannot_change_clock_layout_or_precision_inside_an_owned_rendition() {
    let signals = Arc::new(Signals::default());
    let _lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
    let output = Output::open_preferred("not-a-local-device", signals, Some(96000)).unwrap();
    let stereo = aede_audio::dsp::ChannelLayout::STEREO;
    output.admit_presentation(stereo).unwrap();
    output
        .validate_presentation_source(
            96000,
            stereo,
            None,
            Some(&json!({"bit_depth":32,"floating":false})),
        )
        .unwrap();
    assert!(
        output
            .validate_presentation_source(44100, stereo, None, None)
            .is_err()
    );
    output
        .validate_presentation_source(44100, stereo, Some(96000), None)
        .unwrap();
    for source_rate in [44100, 96000] {
        assert!(
            output
                .validate_presentation_source(source_rate, stereo, Some(88200), None)
                .is_err(),
            "an explicit rate must match the active rendition, not merely be present"
        );
    }
    assert!(
        output
            .validate_presentation_source(
                96000,
                aede_audio::dsp::ChannelLayout::Mask(0x3f),
                None,
                None
            )
            .is_err()
    );
    for precision in [
        json!({"bit_depth":32,"floating":true}),
        json!({"bit_depth":64,"floating":true}),
        json!({"bit_depth":64,"floating":false}),
        json!({"bit_depth":null,"floating":false,"lossless":true}),
    ] {
        assert!(
            output
                .validate_presentation_source(96000, stereo, None, Some(&precision))
                .is_err()
        );
    }
}

#[test]
fn cast_quantizes_once_to_the_source_compatible_grid_and_keeps_32_bit_originals() {
    for source_bits in [16_u16, 24, 32] {
        let signals = Arc::new(Signals::default());
        let client = crate::network::test_support::client("http://127.0.0.1:12340".into());
        let lease = crate::airplay_pcm::Lease::begin_owned(
            &signals.airplay,
            client,
            "local:7".into(),
            crate::airplay_pcm::Target::Chromecast,
        )
        .unwrap();
        signals.volume.store(1_f64.to_bits(), Ordering::Release);
        signals.ramp_ms.store(0, Ordering::Release);
        let mut output =
            Output::open_preferred("no-local-device", signals.clone(), Some(96000)).unwrap();
        let expected: Vec<_> = (0..960_i32)
            .map(|n| {
                let edges = [i32::MIN, i32::MAX, 1, -1, 0, 0x7fff_ff00, -0x7fff_ff00, 257];
                if n < edges.len() as i32 {
                    let mask = -1_i32 << (32 - source_bits);
                    let left = edges[n as usize] & mask;
                    let right = edges[(n as usize + 1) % edges.len()] & mask;
                    [left, right, 0, 0, 0, 0, 0, 0]
                } else {
                    let word = (n * 19 + 123) << (32 - source_bits);
                    [word, -word, 0, 0, 0, 0, 0, 0]
                }
            })
            .collect();
        for frame in &expected {
            output
                .producer
                .push(frame.map(|v| f64::from(v) / 2147483648.))
                .unwrap();
        }
        output.finish();
        output.processed_pcm();
        output
            .admit_presentation_precision(aede_audio::dsp::ChannelLayout::STEREO, Some(source_bits))
            .unwrap();
        signals.paused.store(false, Ordering::Release);
        let mut actual = Vec::new();
        let mut target = [[0; 8]; 8192];
        let deadline = Instant::now() + Duration::from_secs(2);
        while actual.len() < expected.len() {
            let read = lease.read(&mut target).unwrap();
            actual.extend_from_slice(&target[..read.frames]);
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(1));
        }
        output.freeze().unwrap();
        assert_eq!(&actual[..expected.len()], expected);
        assert_eq!(
            lease.format().unwrap().unwrap().bits,
            if source_bits <= 24 { 24 } else { 32 }
        );
        if source_bits <= 24 {
            assert!(
                output
                    .validate_presentation_source(
                        96000,
                        aede_audio::dsp::ChannelLayout::STEREO,
                        None,
                        Some(&json!({"bit_depth":32,"floating":false}))
                    )
                    .is_err()
            );
        }
    }
}

#[test]
fn a_repeated_format_cannot_mutate_the_precision_or_layout_of_an_active_encoder() {
    let signals = Arc::new(Signals::default());
    let client = crate::network::test_support::client("http://127.0.0.1:12340".into());
    let _lease = crate::airplay_pcm::Lease::begin_owned(
        &signals.airplay,
        client,
        "local:7".into(),
        crate::airplay_pcm::Target::Chromecast,
    )
    .unwrap();
    let output = Output::open_preferred("no-local-device", signals, Some(96000)).unwrap();
    output
        .admit_presentation_precision(aede_audio::dsp::ChannelLayout::STEREO, Some(24))
        .unwrap();
    assert!(
        output
            .admit_presentation_precision(aede_audio::dsp::ChannelLayout::STEREO, Some(32))
            .is_err()
    );
    assert!(
        output
            .admit_presentation_precision(aede_audio::dsp::ChannelLayout::MONO, Some(24))
            .is_err()
    );
    output
        .admit_presentation_precision(aede_audio::dsp::ChannelLayout::STEREO, Some(16))
        .unwrap();
}

#[test]
fn a_cast_24_bit_rendition_refuses_an_unknown_next_source_precision() {
    let signals = Arc::new(Signals::default());
    let client = crate::network::test_support::client("http://127.0.0.1:12340".into());
    let _lease = crate::airplay_pcm::Lease::begin_owned(
        &signals.airplay,
        client,
        "local:7".into(),
        crate::airplay_pcm::Target::Chromecast,
    )
    .unwrap();
    let output = Output::open_preferred("no-local-device", signals, Some(96000)).unwrap();
    let layout = aede_audio::dsp::ChannelLayout::STEREO;
    output
        .admit_presentation_precision(layout, Some(24))
        .unwrap();
    for precision in [None, Some(json!({"bit_depth":null,"floating":false}))] {
        assert!(
            output
                .validate_presentation_source(96000, layout, None, precision.as_ref())
                .is_err(),
            "unknown precision cannot be presumed to fit a sealed PCM24 rendition"
        );
    }
}

#[test]
fn reopening_a_cast_voice_retains_the_active_wider_carrier_and_processed_low_bits() {
    let signals = Arc::new(Signals::default());
    let client = crate::network::test_support::client("http://127.0.0.1:12340".into());
    let lease = crate::airplay_pcm::Lease::begin_owned(
        &signals.airplay,
        client,
        "local:7".into(),
        crate::airplay_pcm::Target::Chromecast,
    )
    .unwrap();
    signals.volume.store(1_f64.to_bits(), Ordering::Release);
    signals.ramp_ms.store(0, Ordering::Release);
    let layout = aede_audio::dsp::ChannelLayout::STEREO;
    let original = Output::open_preferred("no-local-device", signals.clone(), Some(96000)).unwrap();
    original
        .admit_presentation_precision(layout, Some(32))
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    let original_epoch = loop {
        let read = lease.read(&mut []).unwrap();
        if read.format.is_some() {
            break read.epoch;
        }
        assert!(
            Instant::now() < deadline,
            "original Cast format was not admitted"
        );
        std::thread::sleep(Duration::from_millis(1));
    };
    drop(original);
    let mut next = Output::open_preferred("no-local-device", signals.clone(), Some(96000)).unwrap();
    next.admit_presentation_precision(layout, Some(24)).unwrap();

    // The clocked output can publish silence while the reopened voice is paused.
    let mut target = [[0; 8]; 8192];
    let deadline = Instant::now() + Duration::from_secs(2);
    let reopened_epoch = loop {
        let read = lease.read(&mut target).unwrap();
        if read.epoch > original_epoch && read.frames != 0 {
            assert_eq!(read.format.unwrap().bits, 32);
            assert!(target[..read.frames].iter().all(|frame| *frame == [0; 8]));
            break read.epoch;
        }
        assert!(
            Instant::now() < deadline,
            "reopened Cast output did not start"
        );
        std::thread::sleep(Duration::from_millis(1));
    };

    let expected = [123, -123, 0, 0, 0, 0, 0, 0];
    next.producer
        .push(expected.map(|v| f64::from(v) / 2147483648.))
        .unwrap();
    next.finish();
    next.processed_pcm();
    signals.paused.store(false, Ordering::Release);
    let deadline = Instant::now() + Duration::from_secs(2);
    let actual = loop {
        let read = lease.read(&mut target).unwrap();
        assert_eq!(read.epoch, reopened_epoch);
        assert_eq!(read.format.unwrap().bits, 32);
        if let Some(frame) = target[..read.frames].iter().find(|frame| **frame != [0; 8]) {
            break *frame;
        }
        assert!(
            Instant::now() < deadline,
            "Cast program sample was not rendered"
        );
        std::thread::sleep(Duration::from_millis(1));
    };
    assert_eq!(actual, expected);
}

#[test]
fn a_new_airplay_output_admits_the_next_native_clock_and_speakers() {
    let signals = Arc::new(Signals::default());
    let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
    let old = Output::open_preferred("not-a-local-device", signals.clone(), Some(44100)).unwrap();
    old.admit_presentation(aede_audio::dsp::ChannelLayout::STEREO)
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    while lease.format().unwrap().is_none() {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(1));
    }
    drop(old);
    while lease.read(&mut [[0; 8]; 8192]).unwrap().frames != 0 {}
    let next = Output::open_speakers(
        "not-a-local-device",
        signals,
        Some(96000),
        Default::default(),
        6,
        false,
        24,
        false,
    )
    .unwrap();
    next.admit_presentation(aede_audio::dsp::ChannelLayout::Mask(0x3f))
        .expect("the next source must reopen its native format under the same TV lease");
    while lease.format().unwrap().unwrap().rate != 96000 {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(1));
    }
    let format = lease.format().unwrap().unwrap();
    assert_eq!(
        (format.rate, format.channels, format.mask),
        (96000, 6, 0x3f)
    );
}

#[test]
fn airplay_software_volume_is_applied_once_and_mute_keeps_all_output_words_silent() {
    for (processed, input, volume, expected) in [
        (false, 0.5_f64, 0.25_f64, 0x10000000_i32),
        (true, 0.125, 0.25, 0x10000000),
        (false, 0.5, 0.0, 0),
    ] {
        let signals = Arc::new(Signals::default());
        let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
        signals.volume.store(volume.to_bits(), Ordering::Release);
        signals.ramp_ms.store(0, Ordering::Release);
        let mut output =
            Output::open_preferred("not-a-local-device", signals.clone(), Some(44100)).unwrap();
        if processed {
            output.processed_pcm();
        }
        let count = 441;
        for _ in 0..count {
            output.producer.push([input; 8]).unwrap();
        }
        output.finish();
        output
            .admit_presentation(aede_audio::dsp::ChannelLayout::STEREO)
            .unwrap();
        signals.paused.store(false, Ordering::Release);
        let mut actual = Vec::new();
        let mut block = [[0; 8]; 8192];
        let deadline = Instant::now() + Duration::from_secs(2);
        while output.consumed.load(Ordering::Acquire) < count as u64 || actual.len() < count {
            let read = lease.read(&mut block).unwrap();
            actual.extend_from_slice(&block[..read.frames]);
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(1));
        }
        output.freeze().unwrap();
        let start = if expected == 0 {
            0
        } else {
            actual.iter().position(|frame| frame[0] != 0).unwrap()
        };
        assert_eq!(
            actual[start..start + count]
                .iter()
                .map(|frame| [frame[0], frame[1]])
                .collect::<Vec<_>>(),
            vec![[expected; 2]; count]
        );
        assert_eq!(signals.volume.load(Ordering::Relaxed), volume.to_bits());
    }
}

#[test]
fn airplay_pcm_resumes_when_the_encoder_temporarily_falls_behind() {
    let signals = Arc::new(Signals::default());
    let lease = crate::airplay_pcm::Lease::begin(&signals.airplay).unwrap();
    signals.volume.store(1_f64.to_bits(), Ordering::Release);
    signals.ramp_ms.store(0, Ordering::Release);
    let mut output = Output::open_speakers(
        "no-such-local-device",
        signals.clone(),
        Some(8000),
        Default::default(),
        2,
        false,
        24,
        false,
    )
    .unwrap();
    let sample = [0.125, -0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    for _ in 0..80 {
        output.producer.push(sample).unwrap();
    }
    output.finish();
    output.processed_pcm();
    output
        .admit_presentation(aede_audio::dsp::ChannelLayout::Mask(3))
        .unwrap();
    signals.paused.store(false, Ordering::Release);
    let deadline = Instant::now() + Duration::from_secs(2);
    while lease.format().unwrap().is_none() {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(1));
    }
    // The encoder briefly stops pulling long enough to fill the two-second PCM queue.
    std::thread::sleep(Duration::from_millis(2200));
    let mut frames = [[0; 8]; 8192];
    let first = lease.read(&mut frames).unwrap();
    assert_eq!(first.frames, frames.len());
    assert_eq!(first.position, 0);
    let programme = [[0x10000000, -0x20000000, 0, 0, 0, 0, 0, 0]; 80];
    assert!(
        frames
            .windows(programme.len())
            .any(|block| block == programme)
    );
    let mut end = first.frames as u64;
    let deadline = Instant::now() + Duration::from_secs(2);
    while end <= 16_000 {
        let read = lease.read(&mut frames).unwrap();
        assert_eq!(read.position, end);
        end += read.frames as u64;
        assert!(Instant::now() < deadline);
        if read.frames == 0 {
            std::thread::sleep(Duration::from_millis(1));
        }
    }
    assert!(!output.failed.load(Ordering::Acquire));
    // Native retirement withdraws the reader before the player restores local output.
    lease.close();
    std::thread::sleep(Duration::from_millis(40));
    output
        .freeze()
        .expect("retired AirPlay output still acknowledges its terminal ramp");
}
