use super::*;
#[test]
fn a_modern_neutral_profile_still_has_final_protection_volume_and_observations() {
    let profile = super::super::super::dsp_settings::DspSettings::neutral();
    assert!(!profile.effects.active());
    let mut post = prepare_post(&profile, 48000, 0.5)
        .unwrap()
        .expect("modern output stage");
    post.push(
        crate::playback::bus_test_support::stereo([0.25, -0.25]),
        0.5,
    )
    .unwrap();
    assert_eq!(
        post.pop(),
        Some(crate::playback::bus_test_support::stereo([0.125, -0.125]))
    );
    assert_eq!(post.diagnostics().input_frames, 1);
}

#[test]
fn final_multichannel_filter_frames_must_reach_the_callback_before_input_closes() {
    let mut profile = super::super::super::dsp_settings::DspSettings::neutral();
    profile.effects.ceiling_db = Some(-1.);
    profile.effects.impulse = Some(std::sync::Arc::new(
        aede_audio::dsp::effects::Impulse::new(48000, 1, &[0.5, 0.25, 0.125]).unwrap(),
    ));
    let mut post = super::super::super::post_processing::Post::for_channels(48000, 8, &profile, 1.)
        .unwrap()
        .unwrap();
    for _ in 0..100 {
        post.push([0.1; 8], 1.).unwrap();
    }
    let tail = post.finish().unwrap() as u64;
    let sent = 100 + tail;
    let signals = super::super::super::output::Signals::default();
    signal_end(&signals, sent, 0, Some(&post));
    assert!(!signals.finished.load(Ordering::Acquire));
    assert!(post.pop().is_some());
    signal_end(&signals, sent, 1, Some(&post));
    assert!(!signals.finished.load(Ordering::Acquire));
    let mut delivered = 1;
    while post.pop().is_some() {
        delivered += 1;
    }
    assert_eq!(delivered, sent);
    signal_end(&signals, sent, delivered, Some(&post));
    assert!(signals.finished.load(Ordering::Acquire));
}

#[test]
fn speaker_clock_reselection_retains_the_original_impulse_resource() {
    let mut settings = super::super::super::dsp_settings::DspSettings::neutral();
    let ir = std::sync::Arc::new(
        aede_audio::dsp::effects::Impulse::new(96000, 1, &[0.5, 0.25, -0.125, 0.0625, 0.03125])
            .unwrap(),
    );
    settings.effects.impulse = Some(ir.clone());
    let (captured, _) = prepare_captured_output(settings, Policy::Dsp, 48000, 1.).unwrap();
    let retained = captured.effects.impulse.as_ref().unwrap();
    assert_eq!(
        retained.sample_rate(),
        96000,
        "retain the source clock rather than the first output clock"
    );
    assert_eq!(retained.coefficients(), ir.coefficients());
    let mut wide =
        super::super::super::post_processing::Post::for_channels(96000, 8, &captured, 1.)
            .unwrap()
            .unwrap();
    assert_eq!(wide.diagnostics().convolution_tail_frames, 4);
    wide.push([0.1; 8], 1.).unwrap();
    assert_eq!(wide.finish().unwrap(), 4);
    for coefficient in [0.5, 0.25, -0.125, 0.0625, 0.03125] {
        let frame = wide.pop().unwrap();
        assert!(
            frame
                .iter()
                .all(|sample| (*sample - 0.1 * coefficient).abs() < 1e-6)
        );
    }
    assert!(wide.pop().is_none());
}

// This source worker is deliberately unreachable; these cases exercise only the real local
// source processor and post-mix observations, without opening a hardware output or an audio visit.
fn live_control_voice() -> Voice {
    let client = crate::network::test_support::client("http://127.0.0.1:0".into());
    let mut voice = Voice::open(
        &client,
        "track:live".into(),
        0,
        (
            48000,
            Policy::Dsp,
            super::super::super::dsp_settings::DspSettings::neutral(),
            false,
        ),
        0,
        42,
    );
    voice.format = Some(super::super::super::protocol::format(
        &serde_json::json!({"type":"format","track":"track:live","encoding":"f32le",
            "sample_rate":48000,"channels":2,"epoch":0,"position_ms":0,"pcm_peak":1.,"client_dsp":true}),
        "track:live",
        48000,
    ).unwrap());
    voice
}

#[test]
fn native_dsp_keeps_only_a_short_reserve_of_source_processed_audio() {
    for rate in [44100, 48000] {
        let mut voice = live_control_voice();
        voice.independent = true;
        voice.format.as_mut().unwrap().rate = rate;
        voice
            .raw
            .resize(8192, crate::playback::bus_test_support::stereo([0.125; 2]));
        for _ in 0..8 {
            voice.process_own().unwrap();
        }
        // The SRC emits a complete FFT quantum and can cross the ten-millisecond watermark.
        assert!(
            (480..=1200).contains(&voice.frames.len()),
            "source rate {rate}: {} frames prepared",
            voice.frames.len()
        );
        assert!(voice.raw.len() >= 6400);
        assert_eq!(
            voice.decoded_reserve(),
            voice.frames.len() + voice.raw.len() * 48000 / rate as usize
        );
        let raw = voice.raw.len();
        voice.process_own().unwrap();
        assert_eq!(
            voice.raw.len(),
            raw,
            "already processed reserve must stay bounded"
        );
        voice.frames.clear();
        for _ in 0..8 {
            voice.process_own().unwrap();
            if !voice.frames.is_empty() {
                break;
            }
        }
        assert!((1..=1200).contains(&voice.frames.len()));
        assert!(voice.raw.len() < raw);
    }
}

#[test]
fn stereo_dsp_uses_the_short_lead_on_a_device_with_extra_physical_outputs() {
    let profile = super::super::super::dsp_settings::DspSettings::neutral();
    // A stereo source keeps this two-channel Post even when CPAL opens a four-output device.
    let post = prepare_post(&profile, 96000, 1.).unwrap().unwrap();
    let stereo = post.diagnostics();
    assert_eq!(stereo.output_channels, 2);
    assert!(!needs_preparation_reserve(&stereo, false));
    assert!(needs_preparation_reserve(&stereo, true));
    let multichannel =
        super::super::super::post_processing::Post::with_channels(96000, 4, profile.effects, 1.)
            .unwrap();
    assert!(needs_preparation_reserve(
        &multichannel.diagnostics(),
        false
    ));
    assert!(needs_preparation_reserve(
        &aede_audio::dsp::effects::DspDiagnostics {
            convolution_quantum_frames: 128,
            ..stereo
        },
        false
    ));
}

#[test]
fn overlap_reserve_tracks_the_shorter_voice_until_the_current_one_can_finish_the_mix() {
    assert_eq!(overlap_reserve(usize::MAX, 256, 1024), 256);
    assert_eq!(overlap_reserve(240, 4000, 480), 240);
    assert_eq!(overlap_reserve(480, 4000, 480), 4000);
}

#[test]
fn live_controls_refresh_gain_and_headroom_observed_for_the_same_source() {
    let mut voice = live_control_voice();
    let original = voice.source_controls().unwrap().unwrap();
    let mut processing = Processing::new(48000);
    processing
        .begin_output(voice.token, 48000, original.tone, original.gain_db, true)
        .unwrap();
    voice.started_processing = true;
    let mut post = prepare_post(&voice.settings, 48000, 1.).unwrap().unwrap();
    post.observe_source_controls(Some(original)).unwrap();
    assert_eq!(post.diagnostics().source_gain_db, Some(0.));
    assert_eq!(post.diagnostics().preventive_headroom_db, Some(0.));
    let mut desired = voice.settings.clone();
    desired.bass = 6.;
    desired.preamp = -3.;
    let expected = voice.live_controls(&desired).unwrap().unwrap();
    let token = voice.token;
    update_live_controls(
        &mut voice,
        &mut processing,
        &desired,
        Some(&mut post),
        Some(token),
    )
    .unwrap();
    assert_eq!(
        voice.token, token,
        "editing controls retains the source occurrence"
    );
    assert_eq!(post.diagnostics().source_gain_db, Some(expected.gain_db));
    assert_eq!(
        post.diagnostics().preventive_headroom_db,
        expected.headroom.map(|h| h.gain_db)
    );
    assert!(post.diagnostics().measured_peak);
}

#[test]
fn controls_refused_after_source_completion_do_not_claim_a_gain_change() {
    let mut voice = live_control_voice();
    let original = voice.source_controls().unwrap().unwrap();
    let mut processing = Processing::new(48000);
    processing
        .begin_output(voice.token, 48000, original.tone, original.gain_db, true)
        .unwrap();
    processing
        .push(&[crate::playback::bus_test_support::stereo([0.1, -0.1]); 1024])
        .unwrap();
    processing.end().unwrap();
    processing.finish().unwrap();
    voice.started_processing = true;
    let mut post = prepare_post(&voice.settings, 48000, 1.).unwrap().unwrap();
    post.observe_source_controls(Some(original)).unwrap();
    post.finish().unwrap();
    let mut desired = voice.settings.clone();
    desired.bass = 6.;
    desired.preamp = -3.;
    let token = voice.token;
    update_live_controls(
        &mut voice,
        &mut processing,
        &desired,
        Some(&mut post),
        Some(token),
    )
    .unwrap();
    assert_eq!(
        voice.settings.bass, 0.,
        "fully generated PCM cannot be retagged as newly processed"
    );
    assert_eq!(voice.settings.preamp, 0.);
    assert_eq!(post.diagnostics().source_gain_db, Some(original.gain_db));
    assert_eq!(
        post.diagnostics().preventive_headroom_db,
        original.headroom.map(|h| h.gain_db)
    );
}

#[test]
fn future_voice_controls_are_retained_without_overwriting_the_observed_source() {
    let mut voice = live_control_voice();
    let original = voice.source_controls().unwrap().unwrap();
    let mut processing = Processing::new(48000);
    let mut post = prepare_post(&voice.settings, 48000, 1.).unwrap().unwrap();
    post.observe_source_controls(Some(original)).unwrap();
    let mut desired = voice.settings.clone();
    desired.bass = 6.;
    desired.preamp = -3.;
    update_live_controls(
        &mut voice,
        &mut processing,
        &desired,
        Some(&mut post),
        Some(7),
    )
    .unwrap();
    assert_eq!(voice.settings.bass, 6.);
    assert_eq!(voice.settings.preamp, -3.);
    assert_eq!(post.diagnostics().source_gain_db, Some(original.gain_db));
    let captured = voice.source_controls().unwrap().unwrap();
    assert_eq!(captured.gain_db, -3.);
    processing
        .begin_output(voice.token, 48000, captured.tone, captured.gain_db, true)
        .unwrap();
    voice.started_processing = true;
    post.observe_source_controls(None).unwrap();
    desired.preamp = -9.;
    update_live_controls(&mut voice, &mut processing, &desired, Some(&mut post), None).unwrap();
    assert_eq!(voice.settings.preamp, -9.);
    assert_eq!(
        post.diagnostics().source_gain_db,
        None,
        "a mix has no single source gain"
    );
}

#[test]
fn pending_source_retains_validated_controls_before_its_format_arrives() {
    let mut voice = live_control_voice();
    let original = voice.source_controls().unwrap().unwrap();
    let format = voice.format.take().unwrap();
    let mut processing = Processing::new(48000);
    let mut post = prepare_post(&voice.settings, 48000, 1.).unwrap().unwrap();
    post.observe_source_controls(Some(original)).unwrap();
    let mut desired = voice.settings.clone();
    desired.bass = 6.;
    desired.treble = -4.;
    desired.preamp = -3.;
    desired.normalize = aede_audio::playback::Normalization::Track;
    desired.render.output_rate = Some(96000);
    update_live_controls(
        &mut voice,
        &mut processing,
        &desired,
        Some(&mut post),
        Some(7),
    )
    .unwrap();
    assert_eq!(
        (
            voice.settings.bass,
            voice.settings.treble,
            voice.settings.preamp
        ),
        (6., -4., -3.)
    );
    assert_eq!(
        voice.settings.normalize,
        aede_audio::playback::Normalization::Off
    );
    assert_eq!(voice.settings.render.output_rate, None);
    assert_eq!(post.diagnostics().source_gain_db, Some(original.gain_db));
    desired.preamp = f32::NAN;
    assert!(
        update_live_controls(
            &mut voice,
            &mut processing,
            &desired,
            Some(&mut post),
            Some(7)
        )
        .is_err()
    );
    assert_eq!(
        voice.settings.preamp, -3.,
        "invalid pending controls cannot replace valid ones"
    );
    voice.format = Some(format);
    let captured = voice.source_controls().unwrap().unwrap();
    assert_eq!(
        captured.tone,
        aede_audio::dsp::ToneControls::new(6., -4.).unwrap()
    );
    assert_eq!(captured.gain_db, -3.);
    assert_eq!(
        post.diagnostics().source_gain_db,
        Some(original.gain_db),
        "source admission does not rewrite another source's observations"
    );
}

#[test]
fn a_running_legacy_neutral_stream_can_enable_its_first_eq_with_pending_normalization() {
    let captured = super::super::super::dsp_settings::DspSettings::default();
    assert!(!captured.requires_post());
    let mut desired = captured.clone();
    desired.effects.equalizer.enabled = true;
    desired.effects.equalizer.bands[2].gain_db = 6.;
    let (_, post) = prepare_captured_output(captured.clone(), Policy::Dsp, 48000, 0.5).unwrap();
    let mut post = post.expect("DSP output needs a live-ready neutral stage from the first frame");
    desired.normalize = aede_audio::playback::Normalization::Album;
    desired.render.output_rate = Some(96000);
    desired.effects.ceiling_db = Some(-6.);
    let effective = captured
        .live_filter_profile(&desired, 48000)
        .unwrap()
        .unwrap();
    assert_eq!(effective.normalize, captured.normalize);
    assert_eq!(effective.render, captured.render);
    post.transition_to(effective.effects.clone()).unwrap();
    let frequency = f64::from(desired.effects.equalizer.bands[2].frequency_hz);
    let mut frames = Vec::new();
    for i in 0..4096 {
        let phase = std::f64::consts::TAU * frequency * f64::from(i) / 48000.;
        let input = crate::playback::bus_test_support::stereo([0.1, 0.1 * phase.sin() as f32]);
        post.push(input, 0.5).unwrap();
        while let Some(frame) = post.pop() {
            frames.push(frame);
        }
    }
    post.finish().unwrap();
    while let Some(frame) = post.pop() {
        frames.push(frame);
    }
    assert_eq!(frames.len(), 4096);
    let settled = &frames[3000..];
    assert!(settled.iter().all(|frame| (frame[0] - 0.05).abs() < 1e-5));
    let band_peak = settled
        .iter()
        .map(|frame| frame[1].abs())
        .fold(0., f32::max);
    assert!((band_peak - 0.05 * 10_f32.powf(6. / 20.)).abs() < 1e-3);
    assert!(
        post.stats().is_none(),
        "pending true-peak settings need a reopen"
    );
    assert_eq!(post.guarded_samples(), 0);
    assert_eq!(post.active_profile(), &effective.effects);
}

#[test]
fn a_neutral_without_effects_route_does_not_acquire_a_dsp_stage() {
    let captured = super::super::super::dsp_settings::DspSettings::default();
    let (_, post) = prepare_captured_output(captured, Policy::WithoutEffects, 48000, 0.5).unwrap();
    assert!(post.is_none());
}

#[test]
fn filter_edits_during_final_native_drain_apply_on_the_next_output_open() {
    let captured = super::super::super::dsp_settings::DspSettings::neutral();
    let mut post = prepare_post(&captured, 48000, 0.5).unwrap().unwrap();
    let input = crate::playback::bus_test_support::stereo([0.1, -0.1]);
    for _ in 0..256 {
        post.push(input, 0.5).unwrap();
    }
    assert_eq!(post.finish().unwrap(), 0);
    let pending = post.buffered();
    assert!(
        pending > 0,
        "final PCM is still waiting for the native queue"
    );
    let mut desired = captured.clone();
    desired.effects.equalizer.enabled = true;
    desired.effects.equalizer.bands[2].gain_db = 6.;
    update_live_filters(&mut post, &captured, &desired, 48000).unwrap();
    assert_eq!(post.active_profile(), &captured.effects);
    assert_eq!(post.buffered(), pending);
    for _ in 0..pending {
        assert_eq!(post.pop(), Some(input.map(|value| value * 0.5)));
    }
    assert!(post.pop().is_none());
    // Cleanup can poll the same intent again before the output is closed.
    update_live_filters(&mut post, &captured, &desired, 48000).unwrap();
    let (_, next) = prepare_captured_output(desired.clone(), Policy::Dsp, 48000, 0.5).unwrap();
    assert_eq!(next.unwrap().active_profile(), &desired.effects);
}
