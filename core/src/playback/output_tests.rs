use super::*;
fn completed_signals() -> Signals {
    let signals = Signals::default();
    signals.finished.store(true, Ordering::Release);
    signals
}
#[test]
fn the_first_mute_silences_dsp_frames_already_queued_at_the_device() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    let sample = crate::playback::bus_test_support::stereo([0.25, -0.5]);
    for _ in 0..3 {
        producer.push(sample).unwrap();
    }
    let volume = Arc::new(AtomicU64::new(0.5_f64.to_bits()));
    let signals = Signals::with_volume(volume.clone());
    signals.finished.store(true, Ordering::Release);
    signals.processed.store(true, Ordering::Release);
    signals.paused.store(false, Ordering::Release);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut block = [0.; 2];
    let mut callback = |output: &mut [f64]| {
        render(
            output,
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
    };
    callback(&mut block);
    assert_eq!(block, [0.25, -0.5]);

    volume.store(0_f64.to_bits(), Ordering::Relaxed);
    callback(&mut block);
    assert_eq!(block, [0.; 2]);
    assert_eq!(consumed.load(Ordering::Acquire), 2);

    volume.store(0.5_f64.to_bits(), Ordering::Relaxed);
    callback(&mut block);
    assert_eq!(block, [0.25, -0.5]);
    assert_eq!(consumed.load(Ordering::Acquire), 3);
}

#[test]
fn paused_and_empty_callbacks_do_not_acknowledge_silence_as_listening() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    producer
        .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
        .unwrap();
    let signals = completed_signals();
    let consumed = AtomicU64::new(0);
    let mut samples = [1.; 4];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert_eq!(samples, [0.; 4]);
    assert_eq!(consumed.load(Ordering::Relaxed), 0);
    signals.paused.store(false, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert_eq!(samples, [0.25, -0.25, 0., 0.]);
    assert_eq!(consumed.load(Ordering::Relaxed), 1);
}

#[test]
fn the_clock_settles_without_consuming_or_counting_the_first_programme_frames() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    for value in [0.25, 0.5] {
        producer
            .push(crate::playback::bus_test_support::stereo([value, -value]))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Release);
    signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(96_000);
    let mut transport = segment_transport(96_000, Arc::default(), 0).unwrap();
    transport.clock_silence_frames = 3;
    let mut block = [1.; 4];
    for _ in 0..2 {
        render(
            &mut block,
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        assert_eq!(block, [0.; 4]);
        assert_eq!(consumed.load(Ordering::Acquire), 0);
        assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
    }
    render(
        &mut block,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(block, [0.25, -0.25, 0.5, -0.5]);
    assert_eq!(consumed.load(Ordering::Acquire), 2);
}

#[test]
fn the_duet_pilot_uses_the_measured_signal_without_consuming_the_programme() {
    use aede_audio::device_events::{DuetPilot, PcmClockWarmup};
    use std::time::Duration;

    for (rate, second_hz) in [(44_100, 21_609.), (48_000, 22_303.), (96_000, 22_303.)] {
        let (mut producer, mut consumer) = RingBuffer::new(4);
        producer
            .push(crate::playback::bus_test_support::stereo([0.25, -0.5]))
            .unwrap();
        let signals = completed_signals();
        signals.paused.store(false, Ordering::Release);
        signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
        let consumed = AtomicU64::new(0);
        let mut spectrum = super::super::spectrum::Spectrum::new(rate);
        let mut transport = segment_transport(rate, Arc::default(), 0).unwrap();
        let duration = Duration::from_millis(100);
        let warmup = PcmClockWarmup::DuetPilot {
            silence: duration,
            pilot: DuetPilot::new(duration),
        };
        transport.warm_clock(rate, warmup);
        let pilot_frames = rate as usize / 10;
        let edge_frames = rate as usize / 25;
        let mut pilot = vec![0.; pilot_frames * 2];
        render(
            &mut pilot,
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        let (frames, remainder) = pilot.as_chunks::<2>();
        assert!(remainder.is_empty());
        for (index, frame) in frames.iter().enumerate() {
            let amplitude = 10_f64.powf(-65. / 20.)
                * index.min(pilot_frames - 1 - index).min(edge_frames) as f64
                / edge_frames as f64;
            let expected = [21_117., second_hz].map(|hz| {
                (std::f64::consts::TAU * hz * index as f64 / f64::from(rate)).sin() * amplitude
            });
            assert!(
                frame
                    .iter()
                    .zip(expected)
                    .all(|(a, b)| (a - b).abs() < 1e-12)
            );
        }
        assert_eq!(consumed.load(Ordering::Acquire), 0);
        assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);

        let mut first = [0.; 2];
        render(
            &mut first,
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        assert_eq!(first, [0.25, -0.5]);
        assert_eq!(consumed.load(Ordering::Acquire), 1);
    }
}

#[test]
fn the_duet_restarts_the_pilot_after_pause_or_muted_playback() {
    use aede_audio::device_events::{DuetPilot, PcmClockWarmup};
    use std::time::Duration;

    for paused in [true, false] {
        let (mut producer, mut consumer) = RingBuffer::new(8);
        let signals = completed_signals();
        signals.paused.store(false, Ordering::Release);
        signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
        let consumed = AtomicU64::new(0);
        let mut spectrum = super::super::spectrum::Spectrum::new(48_000);
        let mut transport = segment_transport(48_000, Arc::default(), 0).unwrap();
        transport.warm_clock(
            48_000,
            PcmClockWarmup::DuetPilot {
                silence: Duration::from_millis(4),
                pilot: DuetPilot::new(Duration::from_millis(4)),
            },
        );
        let mut callback = |out: &mut [f64]| {
            render(
                out,
                2,
                &mut consumer,
                &signals,
                &consumed,
                &mut spectrum,
                &mut transport,
            );
        };

        callback(&mut [0.; 192]);
        signals.paused.store(paused, Ordering::Release);
        signals.volume.store(
            (if paused { 1_f64 } else { 0. }).to_bits(),
            Ordering::Relaxed,
        );
        let mut suppressed = [1.; 384];
        callback(&mut suppressed);
        assert!(suppressed.iter().all(|sample| *sample == 0.));

        producer
            .push(crate::playback::bus_test_support::stereo([0.25, -0.5]))
            .unwrap();
        if !paused {
            let mut muted = [1.; 2];
            callback(&mut muted);
            assert_eq!(muted, [0.; 2]);
            assert_eq!(consumed.load(Ordering::Acquire), 1);
            producer
                .push(crate::playback::bus_test_support::stereo([0.25, -0.5]))
                .unwrap();
        }
        let before = consumed.load(Ordering::Acquire);

        signals.paused.store(false, Ordering::Release);
        signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
        let mut restarted = [0.; 384];
        callback(&mut restarted);
        assert_eq!(consumed.load(Ordering::Acquire), before);
        assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
        assert!(restarted.iter().any(|sample| *sample != 0.));
        assert_eq!(restarted[..2], [0.; 2]);

        let mut first = [0.; 2];
        callback(&mut first);
        assert_eq!(first, [0.25, -0.5]);
        assert_eq!(consumed.load(Ordering::Acquire), before + 1);
    }
}

#[test]
fn meters_follow_consumed_stereo_samples_and_clear_on_pause_or_starvation() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    signals.volume.store(0_f64.to_bits(), Ordering::Relaxed);
    producer
        .push(crate::playback::bus_test_support::stereo([0.5, 0.25]))
        .unwrap();
    producer
        .push(crate::playback::bus_test_support::stereo([-0.5, -0.25]))
        .unwrap();
    let consumed = AtomicU64::new(0);
    let mut output = [0.; 4];
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    let levels = signals
        .levels
        .each_ref()
        .map(|v| f64::from_bits(v.load(Ordering::Relaxed)));
    assert_eq!(levels, [0.5, 0.5, 0.25, 0.25]);
    let [left, right] = signals
        .ppm_levels
        .each_ref()
        .map(|level| f64::from_bits(level.load(Ordering::Relaxed)));
    assert!(left > 0. && left < 0.5);
    assert_eq!(left / 2., right);
    assert_eq!(output, [0.; 4]);
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert!(
        signals
            .levels
            .iter()
            .all(|v| v.load(Ordering::Relaxed) == 0_f64.to_bits())
    );
    producer
        .push(crate::playback::bus_test_support::stereo([1., 1.]))
        .unwrap();
    signals.paused.store(true, Ordering::Relaxed);
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert!(
        signals
            .levels
            .iter()
            .all(|v| v.load(Ordering::Relaxed) == 0_f64.to_bits())
    );
    assert_eq!(consumer.slots(), 1);
}

#[test]
fn equalizer_level_measures_written_output_with_flaccompagnon_gain() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    producer
        .push(crate::playback::bus_test_support::stereo([0.5, 0.25]))
        .unwrap();
    let mut output = [0_f64; 2];
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &AtomicU64::new(0),
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    let expected = ((0.25_f64.powi(2) + 0.125_f64.powi(2)) / 2.).sqrt() * 4.;
    assert!((f64::from_bits(signals.level.load(Ordering::Relaxed)) - expected).abs() < 0.00001);
    signals.volume.store(0_f64.to_bits(), Ordering::Relaxed);
    producer
        .push(crate::playback::bus_test_support::stereo([1., 1.]))
        .unwrap();
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &AtomicU64::new(0),
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert_eq!(signals.level.load(Ordering::Relaxed), 0_f64.to_bits());
}

#[test]
fn explicit_pause_fades_the_queued_waveform_without_replaying_or_discarding_it() {
    let source = |frame: usize| {
        if frame == 383 {
            return [0.; 2];
        }
        let phase = frame as f64 * 0.73;
        [phase.sin() * 0.6, (phase * 0.8).cos() * 0.4]
    };
    let (mut producer, mut consumer) = RingBuffer::new(2048);
    for frame in 0..1024 {
        producer
            .push(crate::playback::bus_test_support::stereo(source(frame)))
            .unwrap();
    }
    let signals = completed_signals();
    signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut output = [0_f64; 512];
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!([output[510], output[511]], source(255));

    signals.paused.store(true, Ordering::Relaxed);
    // Deliberately split the fade across device callbacks.
    for offset in [0, 128] {
        let rendered = render(
            &mut output[..256],
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        assert_eq!(rendered.silent_tail, offset == 128);
        for (frame, actual) in output[..256].as_chunks::<2>().0.iter().enumerate() {
            let frame = frame + offset;
            let t = (240_usize.saturating_sub(frame)) as f64 / 240.;
            let gain = t * t * (3. - 2. * t);
            let expected = source(256 + frame).map(|sample| sample * gain);
            assert!((actual[0] - expected[0]).abs() < 1e-12, "frame {frame}");
            assert!((actual[1] - expected[1]).abs() < 1e-12, "frame {frame}");
        }
    }
    assert_eq!(consumed.load(Ordering::Relaxed), 496);
    assert_eq!(consumer.slots(), 528);

    signals.paused.store(false, Ordering::Relaxed);
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    let first = source(496).map(|sample| sample / 240.);
    assert!((output[0] - first[0]).abs() < 1e-12);
    assert!((output[1] - first[1]).abs() < 1e-12);
    assert_eq!([output[510], output[511]], source(751));
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
}

#[test]
fn pause_falls_back_to_the_last_value_when_no_pcm_is_queued() {
    let (mut producer, mut consumer) = RingBuffer::new(1024);
    for _ in 0..256 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.8, 0.8]))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut samples = [0_f64; 512];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    let previous = samples[510];
    signals.paused.store(true, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert!((samples[0] - previous).abs() < 0.005);
    assert!(
        samples
            .as_chunks::<2>()
            .0
            .iter()
            .map(|s| s[0])
            .collect::<Vec<_>>()
            .windows(2)
            .all(|s| (s[0] - s[1]).abs() < 0.005)
    );
    assert_eq!(samples[510], 0.);
    assert_eq!(consumed.load(Ordering::Relaxed), 256);
    assert_eq!(consumer.slots(), 0);
}

#[test]
fn seek_flush_counts_the_faded_frames_and_retires_the_remaining_old_audio() {
    let (mut producer, mut consumer) = RingBuffer::new(1024);
    for _ in 0..512 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.8, 0.8]))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let reset = Arc::new(super::super::transport::Reset::default());
    let mut transport = super::super::transport::Transport::new(48000, reset.clone());
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut samples = [0_f64; 512];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    signals.paused.store(true, Ordering::Relaxed);
    reset.requested.store(1, Ordering::Release);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(reset.applied.load(Ordering::Acquire), 1);
    assert_eq!(reset.consumed.load(Ordering::Relaxed), 496);
    assert_eq!(consumed.load(Ordering::Relaxed), 0);
    assert_eq!(consumer.slots(), 0);
    for _ in 0..256 {
        producer
            .push(crate::playback::bus_test_support::stereo([-0.8, -0.8]))
            .unwrap();
    }
    signals.paused.store(false, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert!(samples[0].abs() < 0.005);
    assert!(
        samples
            .as_chunks::<2>()
            .0
            .iter()
            .map(|s| s[0])
            .collect::<Vec<_>>()
            .windows(2)
            .all(|s| (s[0] - s[1]).abs() < 0.005)
    );
    assert_eq!(samples[510], -0.4);
    assert_eq!(consumed.load(Ordering::Relaxed), 256);
}

#[test]
fn reset_in_a_callback_keeps_its_consumed_frames_in_the_old_epoch() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    producer
        .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
        .unwrap();
    producer
        .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
        .unwrap();
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(10);
    let reset = Arc::new(super::super::transport::Reset::default());
    reset.requested.store(1, Ordering::Release);
    let mut transport = super::super::transport::Transport::new(48000, reset.clone());
    let mut samples = [0_f64; 8];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut transport,
    );
    assert_eq!(reset.applied.load(Ordering::Acquire), 1);
    assert_eq!(reset.consumed.load(Ordering::Relaxed), 12);
    assert_eq!(consumed.load(Ordering::Relaxed), 0);
}

#[test]
fn startup_retains_a_small_reserve_before_consuming_pcm() {
    let (mut producer, mut consumer) = RingBuffer::new(24000);
    for _ in 0..128 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    let signals = Signals::default();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut samples = [0_f64; 512];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(samples, [0.; 512]);
    assert_eq!(consumed.load(Ordering::Relaxed), 0);
    assert_eq!(consumer.slots(), 128);
    for _ in 128..4800 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(samples[0], 0.25);
    assert_eq!(consumed.load(Ordering::Relaxed), 256);
    assert_eq!(consumer.slots(), 4800 - 256);
}

#[test]
fn starvation_recovers_its_reserve_and_counts_all_held_output_frames() {
    let (mut producer, mut consumer) = RingBuffer::new(4000);
    let signals = Signals::default();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(8000);
    let mut transport = super::super::transport::Transport::new(8000, Arc::default());
    let mut samples = [0_f64; 512];
    for _ in 0..800 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    for _ in 0..4 {
        render(
            &mut samples,
            2,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
    }
    assert_eq!(consumed.load(Ordering::Relaxed), 800);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 224);
    for _ in 0..100 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 800);
    assert_eq!(consumer.slots(), 100);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 480);
    signals.paused.store(true, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 480);
    for _ in 100..800 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    signals.paused.store(false, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 1056);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 480);
    assert!(samples[0].abs() < 0.01);
    assert_eq!(samples[510], 0.25);
}

#[test]
fn completed_short_sources_bypass_reserve_without_reporting_starvation() {
    let (mut producer, mut consumer) = RingBuffer::new(4000);
    let signals = Signals::default();
    signals.paused.store(false, Ordering::Relaxed);
    for _ in 0..10 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(8000);
    let mut transport = super::super::transport::Transport::new(8000, Arc::default());
    let mut samples = [0_f64; 512];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumer.slots(), 10);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
    signals.finished.store(true, Ordering::Release);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 10);
    assert_eq!(samples[0], 0.25);
    assert_eq!(samples[20], 0.);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
}

#[test]
fn reset_discards_the_old_reserve_and_holds_the_new_segment() {
    let (mut producer, mut consumer) = RingBuffer::new(4000);
    let signals = Signals::default();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let reset = Arc::new(super::super::transport::Reset::default());
    let mut spectrum = super::super::spectrum::Spectrum::new(8000);
    let mut transport = super::super::transport::Transport::new(8000, reset.clone());
    let mut samples = [0_f64; 512];
    for _ in 0..800 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert!(f64::from_bits(signals.ppm_levels[0].load(Ordering::Relaxed)) > 0.25);
    signals.paused.store(true, Ordering::Relaxed);
    reset.requested.store(1, Ordering::Release);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(
        signals.ppm_levels[0].load(Ordering::Relaxed),
        0_f64.to_bits()
    );
    assert_eq!(reset.applied.load(Ordering::Acquire), 1);
    assert_eq!(reset.consumed.load(Ordering::Relaxed), 256 + 40);
    assert_eq!(consumer.slots(), 0);
    producer
        .push(crate::playback::bus_test_support::stereo([-0.5, 0.5]))
        .unwrap();
    signals.paused.store(false, Ordering::Relaxed);
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 0);
    assert_eq!(consumer.slots(), 1);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
    assert_eq!(samples, [0.; 512]);
}

#[test]
fn brief_producer_stalls_fit_both_playback_reserves_without_losing_samples_or_clock() {
    let cases = [8000, 48000, 192000]
        .into_iter()
        .flat_map(|rate| [100, 500].map(|buffer_ms| (rate, buffer_ms)));
    for (rate, buffer_ms) in cases {
        let settings = aede_audio::playback::RenderSettings {
            buffer_ms,
            ..Default::default()
        };
        let (mut producer, mut consumer) = RingBuffer::new(settings.buffer_frames(rate).unwrap());
        let signals = Signals::default();
        signals.paused.store(false, Ordering::Relaxed);
        let consumed = AtomicU64::new(0);
        let mut spectrum = super::super::spectrum::Spectrum::new(rate);
        let mut transport = super::super::transport::Transport::new(rate, Arc::default())
            .with_reserve_frames(settings.prefill_frames(rate).unwrap())
            .unwrap();
        let mut samples = [0_f64; 512];
        let cycle = (rate / 256 / 5).max(2) as usize;
        let stall = (rate / 256 / 25).max(1) as usize;
        let blocks = rate as usize * 2 / 256;
        for block in 0..blocks {
            if block % cycle >= stall || block == 0 {
                while producer.slots() > 0 {
                    producer
                        .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
                        .unwrap();
                }
            }
            render(
                &mut samples,
                2,
                &mut consumer,
                &signals,
                &consumed,
                &mut spectrum,
                &mut transport,
            );
            assert!(
                samples
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .all(|sample| *sample == [0.25, -0.25])
            );
        }
        assert_eq!(consumed.load(Ordering::Relaxed), (blocks * 256) as u64);
        assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
    }
}

#[test]
fn automatically_rerouted_output_keeps_consuming_pcm() {
    let (mut producer, mut consumer) = RingBuffer::new(512);
    for _ in 0..512 {
        producer
            .push(crate::playback::bus_test_support::stereo([0.5, -0.5]))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let failed = AtomicBool::new(false);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut samples = [0_f64; 512];
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 256);
    record_error(&failed, cpal::ErrorKind::DeviceChanged);
    assert!(!failed.load(Ordering::Relaxed));
    assert!(!signals.paused.load(Ordering::Relaxed));
    render(
        &mut samples,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 512);
    assert!(
        samples
            .as_chunks::<2>()
            .0
            .iter()
            .all(|sample| *sample == [0.25, -0.25])
    );
}

#[test]
fn device_and_backend_faults_remain_fatal_after_a_later_reroute() {
    for kind in [
        cpal::ErrorKind::DeviceNotAvailable,
        cpal::ErrorKind::StreamInvalidated,
        cpal::ErrorKind::BackendError,
    ] {
        let failed = AtomicBool::new(false);
        record_error(&failed, kind);
        assert!(failed.load(Ordering::Relaxed));
        record_error(&failed, cpal::ErrorKind::DeviceChanged);
        assert!(failed.load(Ordering::Relaxed));
    }
}

#[test]
fn an_available_original_clock_precedes_the_default_but_cd_admission_stays_exact() {
    let config = |rate| {
        cpal::SupportedStreamConfig::new(
            2,
            rate,
            cpal::SupportedBufferSize::Unknown,
            cpal::SampleFormat::F32,
        )
    };
    assert_eq!(
        choose_clock(config(48000), Some(config(44100)), false)
            .unwrap()
            .sample_rate(),
        44100
    );
    assert_eq!(
        choose_clock(config(48000), None, false)
            .unwrap()
            .sample_rate(),
        48000
    );
    assert!(choose_clock(config(48000), None, true).is_err());
}

#[test]
fn an_explicit_new_segment_ramps_once_while_compatible_track_joins_stay_exact() {
    let rate = 48000;
    let fade = rate as usize / 200 + 1;
    let source: Vec<[f64; 2]> = (0..fade + 137)
        .map(|i| {
            if i < fade + 37 {
                [0.75, -0.5]
            } else {
                [-0.25, 0.125]
            }
        })
        .collect();
    let (mut producer, mut consumer) = RingBuffer::new(source.len() + 1);
    for frame in &source {
        producer
            .push(crate::playback::bus_test_support::stereo(*frame))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Release);
    signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(rate);
    let mut transport = segment_transport(rate, Arc::default(), 5).unwrap();
    let mut first = vec![0_f64; fade * 2];
    render(
        &mut first,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(first[0], 0.);
    assert_eq!(&first[first.len() - 2..], &[0.75, -0.5]);
    let mut joined = vec![0_f64; 137 * 2];
    render(
        &mut joined,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(
        joined.iter().map(|s| s.to_bits()).collect::<Vec<_>>(),
        source[fade..]
            .iter()
            .flatten()
            .map(|s| s.to_bits())
            .collect::<Vec<_>>()
    );
    assert_eq!(consumed.load(Ordering::Acquire), source.len() as u64);
}

#[test]
fn signed_24_bit_output_represents_full_scale_without_crossing_its_positive_limit() {
    for channels in [1, 2] {
        let (mut producer, mut consumer) = RingBuffer::new(4);
        for value in [-1., 0., 1.] {
            producer
                .push(crate::playback::bus_test_support::stereo([value; 2]))
                .unwrap();
        }
        let signals = completed_signals();
        signals.paused.store(false, Ordering::Release);
        signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
        let consumed = AtomicU64::new(0);
        let mut spectrum = super::super::spectrum::Spectrum::new(44100);
        let mut transport = super::super::transport::Transport::new(44100, Arc::default());
        let mut output = vec![cpal::I24::new(0).unwrap(); 3 * channels];
        render(
            &mut output,
            channels,
            &mut consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        let raw: Vec<_> = output.iter().map(|sample| sample.inner()).collect();
        let expected: Vec<_> = [-8_388_608, 0, 8_388_607]
            .into_iter()
            .flat_map(|value| std::iter::repeat_n(value, channels))
            .collect();
        assert_eq!(raw, expected);
        assert_eq!(consumed.load(Ordering::Relaxed), 3);
    }
}

#[test]
fn low_level_integer_output_is_dithered_without_biasing_the_signal() {
    let n = 30000;
    let (mut producer, mut consumer) = RingBuffer::new(n + 1);
    for _ in 0..n {
        producer
            .push(crate::playback::bus_test_support::stereo(
                [0.25 / 32768.; 2],
            ))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Release);
    signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut data = vec![0_i16; n * 2];
    render(
        &mut data,
        2,
        &mut consumer,
        &signals,
        &AtomicU64::new(0),
        &mut spectrum,
        &mut transport,
    );
    let mean = data.iter().map(|&x| f64::from(x)).sum::<f64>() / data.len() as f64;
    assert!((mean - 0.25).abs() < 0.02, "mean {mean}");
    assert!(data.iter().any(|&x| x < 0) && data.iter().any(|&x| x > 0));
}

#[test]
fn protected_pcm_is_not_multiplied_by_the_device_volume_a_second_time() {
    let (mut producer, mut consumer) = RingBuffer::new(4);
    producer
        .push(crate::playback::bus_test_support::stereo([0.125, -0.125]))
        .unwrap();
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    signals.volume.store(0.5_f64.to_bits(), Ordering::Relaxed);
    signals.processed.store(true, Ordering::Release);
    let consumed = AtomicU64::new(0);
    let mut output = [0.; 2];
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert_eq!(output, [0.125, -0.125]);
    assert_eq!(consumed.load(Ordering::Relaxed), 1);
}

#[test]
fn a_short_prefill_can_start_but_never_hides_a_real_underrun() {
    let (mut producer, mut consumer) = RingBuffer::new(1024);
    producer
        .push(crate::playback::bus_test_support::stereo([0.25; 2]))
        .unwrap();
    let signals = Signals::default();
    signals.paused.store(false, Ordering::Relaxed);
    signals.short_prefill.store(true, Ordering::Release);
    let consumed = AtomicU64::new(0);
    let mut output = [0.; 4];
    render(
        &mut output,
        2,
        &mut consumer,
        &signals,
        &consumed,
        &mut super::super::spectrum::Spectrum::new(48000),
        &mut super::super::transport::Transport::new(48000, Arc::default()),
    );
    assert_eq!(consumed.load(Ordering::Relaxed), 1);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 1);
    assert!(!signals.finished.load(Ordering::Relaxed));
}

#[test]
fn an_xrun_is_recoverable_and_cannot_clear_an_existing_terminal_fault() {
    let failed = AtomicBool::new(false);
    record_error(&failed, cpal::ErrorKind::Xrun);
    assert!(!failed.load(Ordering::Relaxed));
    record_error(&failed, cpal::ErrorKind::StreamInvalidated);
    record_error(&failed, cpal::ErrorKind::Xrun);
    assert!(failed.load(Ordering::Relaxed));
}

#[test]
fn eight_channel_callback_keeps_order_and_consumes_frames_once() {
    let source = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08];
    let (mut producer, mut consumer) = RingBuffer::new(8);
    producer.push(source).unwrap();
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Release);
    signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport =
        super::super::transport::Transport::with_ramp_ms(48000, Arc::default(), 0).unwrap();
    let mut output = [9_f64; 16];
    render(
        &mut output,
        8,
        &mut consumer,
        &signals,
        &consumed,
        &mut spectrum,
        &mut transport,
    );
    assert_eq!(&output[..8], &source);
    assert_eq!(&output[8..], &[0.; 8]);
    assert_eq!(consumed.load(Ordering::Acquire), 1);
    assert_eq!(signals.underrun_frames.load(Ordering::Acquire), 0);
}

#[test]
fn processed_integer_callback_uses_the_shared_final_policy_after_one_volume_application() {
    let frames = 1000;
    let (mut producer, mut consumer) = RingBuffer::new(frames + 1);
    for _ in 0..frames {
        producer
            .push(crate::playback::bus_test_support::stereo([0.125, -0.125]))
            .unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Release);
    signals.processed.store(true, Ordering::Release);
    signals.volume.store(0.25_f64.to_bits(), Ordering::Relaxed);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default());
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let count = AtomicU64::new(0);
    let mut actual = vec![0_i16; frames * 2];
    render(
        &mut actual,
        2,
        &mut consumer,
        &signals,
        &count,
        &mut spectrum,
        &mut transport,
    );
    let mut reference = aede_audio::dsp::OutputQuantizer::new(QuantizationMode::PreserveExact);
    let expected: Vec<_> = (0..frames)
        .flat_map(|_| [reference.i16(0.125), reference.i16(-0.125)])
        .collect();
    assert_eq!(actual, expected);
    assert_eq!(transport.quantizer.stats().quantized_samples, 0);
    assert_eq!(count.load(Ordering::Acquire), frames as u64);
}

#[test]
fn sleep_envelope_attenuates_all_output_channels_to_silence_without_changing_saved_volume() {
    let rate = 1000;
    let (mut producer, mut consumer) = RingBuffer::new(10_002);
    for _ in 0..10_002 {
        producer.push([0.25; 8]).unwrap();
    }
    let signals = completed_signals();
    signals.paused.store(false, Ordering::Relaxed);
    signals.sleep.start();
    let volume = signals.volume.load(Ordering::Relaxed);
    let mut output = vec![1_f64; 10_002 * 8];
    render(
        &mut output,
        8,
        &mut consumer,
        &signals,
        &AtomicU64::new(0),
        &mut super::super::spectrum::Spectrum::new(rate),
        &mut super::super::transport::Transport::with_ramp_ms(rate, Arc::default(), 0).unwrap(),
    );
    assert!(output[0] > 0.12 && output[0] < 0.125);
    assert!(output[5000 * 8] > 0.06 && output[5000 * 8] < 0.065);
    assert_eq!(&output[10_001 * 8..], &[0.; 8]);
    for frame in output.as_chunks::<8>().0 {
        assert!(frame.iter().all(|sample| *sample == frame[0]));
    }
    assert_eq!(signals.volume.load(Ordering::Relaxed), volume);
    assert!(signals.sleep.take_completed());
}

#[test]
fn stereo_on_four_channel_interfaces_leaves_unused_outputs_and_eof_silent() {
    for processed in [false, true] {
        let (mut producer, mut consumer) = RingBuffer::new(8);
        let mut source = [0.; 8];
        source[..2].copy_from_slice(&[0.25, -0.5]);
        producer.push(source).unwrap();
        let signals = Signals::default();
        signals.volume.store(1_f64.to_bits(), Ordering::Relaxed);
        signals.paused.store(false, Ordering::Relaxed);
        signals.finished.store(true, Ordering::Relaxed);
        signals.processed.store(processed, Ordering::Relaxed);
        let consumed = AtomicU64::new(0);
        let mut transport =
            super::super::transport::Transport::with_ramp_ms(48000, Arc::default(), 0).unwrap();
        let mut output = [i16::MAX; 8];
        render(
            &mut output,
            4,
            &mut consumer,
            &signals,
            &consumed,
            &mut super::super::spectrum::Spectrum::new(48000),
            &mut transport,
        );
        assert!((output[0] - 8192).abs() <= 2);
        assert!((i32::from(output[1]) + 16384).abs() <= 2);
        assert_eq!(&output[2..], &[0; 6], "processed={processed}");
        assert_eq!(consumed.load(Ordering::Relaxed), 1);
    }
}

#[test]
fn live_render_lead_grows_after_starvation_and_heavy_filters_wait_for_rendered_pcm() {
    assert_eq!(adaptive_lead(1920, 24000, 0), 1920);
    assert_eq!(adaptive_lead(1920, 24000, 1), 3840);
    assert_eq!(adaptive_lead(1920, 24000, 99), 24000);
    for buffer_ms in [100, 500] {
        let settings = aede_audio::playback::RenderSettings {
            buffer_ms,
            ..Default::default()
        };
        let configured = settings.buffer_frames(96000).unwrap();
        let temporary = filter_preparation_frames(96000, 2, settings.transport_window_ms());
        assert_eq!(temporary, 28800);
        let (mut producer, consumer) = RingBuffer::new(configured.max(temporary));
        for i in 0..temporary {
            producer.push(i).unwrap();
        }
        assert_eq!(consumer.slots(), temporary);
        assert_eq!(
            aede_audio::playback::RenderSettings::live_output_frames(96000, configured, 512),
            3840
        );
    }
    assert_eq!(filter_preparation_frames(48000, 8, 1000), 43200);
    assert_eq!(filter_preparation_frames(48000, 8, 4500), 57600);
}

#[test]
fn ordinary_live_edits_reserve_rendered_pcm_without_using_the_full_convolution_buffer() {
    let mut buffer = RingBuffer::new(4800);
    let starting = 1920;
    let reserve = filter_preparation_target(starting, 4800, None);
    for _ in 0..starting {
        buffer.0.push(0).unwrap();
    }
    assert!(buffer.1.slots() < reserve);
    for _ in starting..reserve {
        buffer.0.push(0).unwrap();
    }
    assert_eq!(buffer.1.slots(), 3840);
    assert_eq!(reserve, 3840);
    assert_eq!(filter_preparation_target(starting, 2500, None), 2500);
    assert_eq!(
        filter_preparation_target(starting, 4800, Some(14400)),
        14400
    );
}

#[test]
fn live_dsp_waits_for_decoded_reserve_and_a_complete_callback_then_recovers() {
    let (mut producer, mut consumer) = RingBuffer::new(256);
    let signals = Signals::default();
    signals.processed.store(true, Ordering::Release);
    signals.paused.store(false, Ordering::Release);
    let consumed = AtomicU64::new(0);
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut transport = super::super::transport::Transport::new(48000, Arc::default())
        .with_reserve_frames(2400)
        .unwrap();
    let mut samples = [0_f64; 512];
    let mut callback = |consumer: &mut Consumer<[f64; 8]>| {
        render(
            &mut samples,
            2,
            consumer,
            &signals,
            &consumed,
            &mut spectrum,
            &mut transport,
        );
        consumed.load(Ordering::Acquire)
    };
    let frame = [0.5; 8];
    for _ in 0..255 {
        producer.push(frame).unwrap();
    }
    signals.decoded_reserve.store(3000, Ordering::Release);
    assert_eq!(
        callback(&mut consumer),
        0,
        "decoded PCM alone cannot feed one callback"
    );
    producer.push(frame).unwrap();
    signals.decoded_reserve.store(1000, Ordering::Release);
    assert_eq!(
        callback(&mut consumer),
        0,
        "keep the full configured startup reserve"
    );
    signals.decoded_reserve.store(2400 - 256, Ordering::Release);
    assert_eq!(callback(&mut consumer), 256);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 0);
    assert_eq!(callback(&mut consumer), 256);
    assert_eq!(signals.underrun_frames.load(Ordering::Relaxed), 256);
    assert_eq!(signals.starvation_events.load(Ordering::Relaxed), 1);
    assert_eq!(callback(&mut consumer), 256);
    assert_eq!(
        signals.starvation_events.load(Ordering::Relaxed),
        1,
        "waiting for reserve is the same event"
    );
    for _ in 0..256 {
        producer.push(frame).unwrap();
    }
    signals.decoded_reserve.store(0, Ordering::Release);
    assert_eq!(
        callback(&mut consumer),
        256,
        "after starvation, wait for the network reserve"
    );
    signals.decoded_reserve.store(usize::MAX, Ordering::Release);
    assert_eq!(
        callback(&mut consumer),
        512,
        "a fully decoded short visit can drain before EOF"
    );
}

fn native_integer_callback<T: DeviceSample>(
    frames: &[[f64; 8]],
    channels: usize,
) -> (Vec<T>, aede_audio::dsp::QuantizationStats) {
    let (mut producer, mut consumer) = RingBuffer::new(frames.len() + 1);
    for frame in frames {
        producer.push(*frame).unwrap();
    }
    let signals = completed_signals();
    signals.processed_pcm();
    signals.paused.store(false, Ordering::Release);
    signals.volume.store(0.25_f64.to_bits(), Ordering::Relaxed);
    let count = AtomicU64::new(0);
    let mut transport =
        super::super::transport::Transport::with_ramp_ms(48000, Arc::default(), 0).unwrap();
    let mut spectrum = super::super::spectrum::Spectrum::new(48000);
    let mut output = vec![T::EQUILIBRIUM; frames.len() * channels];
    for block in output.chunks_mut(channels * 61) {
        render(
            block,
            channels,
            &mut consumer,
            &signals,
            &count,
            &mut spectrum,
            &mut transport,
        );
    }
    assert_eq!(count.load(Ordering::Acquire), frames.len() as u64);
    (output, transport.quantizer.stats())
}
#[test]
fn neutral_native_integer_output_retains_exact_cd_and_multichannel_dvd_words() {
    let words: Vec<i16> = (0..2048).map(|i| (i * 31 - 32768) as i16).collect();
    let cd: Vec<_> = words
        .iter()
        .map(|v| {
            let mut bus = [0.; 8];
            bus[0] = f64::from(*v) / 32768.;
            bus[1] = f64::from(v.wrapping_add(1)) / 32768.;
            bus
        })
        .collect();
    let (actual, stats) = native_integer_callback::<i16>(&cd, 2);
    let expected: Vec<_> = words.iter().flat_map(|v| [*v, v.wrapping_add(1)]).collect();
    assert_eq!(
        actual.iter().zip(&expected).position(|(a, b)| a != b),
        None,
        "CD words changed at the final callback"
    );
    assert_eq!(stats.quantized_samples, 0);
    let dvd: Vec<_> = (0..2048)
        .map(|i| {
            let mut frame = [0.; 8];
            for (channel, sample) in frame[..6].iter_mut().enumerate() {
                *sample = f64::from(i * 31 + channel as i32 * 3 - 8_388_608) / 8_388_608.;
            }
            frame
        })
        .collect();
    let (actual, stats) = native_integer_callback::<cpal::I24>(&dvd, 8);
    let actual: Vec<_> = actual.iter().map(|sample| sample.inner()).collect();
    let expected: Vec<_> = dvd
        .iter()
        .flat_map(|f| f.iter().map(|v| (v * 8_388_608.) as i32))
        .collect();
    assert_eq!(
        actual.iter().zip(&expected).position(|(a, b)| a != b),
        None,
        "DVD words or silent channels changed at the final callback"
    );
    assert_eq!(stats.quantized_samples, 0);
}
#[test]
fn fractional_native_rounding_keeps_continuous_dither_when_required() {
    let value = 0.25 / 32768.;
    let frame = [value, -value, 0., 0., 0., 0., 0., 0.];
    let frames = vec![frame; 1000];
    let (actual, stats) = native_integer_callback::<i16>(&frames, 8);
    let mut reference = aede_audio::dsp::TpdfQuantizer::new();
    let expected: Vec<_> = (0..frames.len())
        .flat_map(|_| {
            [
                reference.i16(value),
                reference.i16(-value),
                0,
                0,
                0,
                0,
                0,
                0,
            ]
        })
        .collect();
    assert_eq!(actual, expected);
    assert_eq!(stats.quantized_samples, (frames.len() * 2) as u64);
}

#[test]
fn neutral_dsp_does_not_dither_exact_signed_32_bit_words() {
    let source: Vec<_> = (0..2048)
        .map(|n| {
            let mut frame = [0.; 8];
            for (c, sample) in frame.iter_mut().enumerate() {
                *sample = f64::from((c as i32 + 1) * 0x1000001 + n * 19) / 2147483648.;
            }
            frame
        })
        .collect();
    let (actual, stats) = native_integer_callback::<i32>(&source, 8);
    let expected: Vec<_> = source
        .iter()
        .flatten()
        .map(|v| (v * 2147483648.) as i32)
        .collect();
    assert_eq!(actual, expected);
    assert_eq!(stats.quantized_samples, 0);
}

#[test]
fn actual_phemios_pcm_callback_has_no_heap_operations_in_stereo_and_surround() {
    fn check<T: DeviceSample>() {
        for channels in [2, 6, 8] {
            let (mut producer, mut consumer) = RingBuffer::new(1024);
            for _ in 0..512 {
                producer.push([0.125; 8]).unwrap();
            }
            let signals = completed_signals();
            signals.paused.store(false, Ordering::Release);
            let consumed = AtomicU64::new(0);
            let mut spectrum = super::super::spectrum::Spectrum::new(96000);
            let mut transport = super::super::transport::Transport::new(96000, Arc::default());
            let mut samples = vec![T::EQUILIBRIUM; 256 * channels];
            for paused in [false, true, false] {
                signals.paused.store(paused, Ordering::Release);
                let audit = aede_audio::realtime_audit::Scope::enter().unwrap();
                render(
                    &mut samples,
                    channels,
                    &mut consumer,
                    &signals,
                    &consumed,
                    &mut spectrum,
                    &mut transport,
                );
                let stats = audit.finish();
                assert_eq!(
                    (stats.allocations, stats.deallocations),
                    (0, 0),
                    "{channels} channels: {stats:?}"
                );
            }
        }
    }
    check::<f64>();
    check::<f32>();
    check::<i16>();
    check::<cpal::I24>();
    check::<i32>();
}
