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
