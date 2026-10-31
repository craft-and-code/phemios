use super::*;
#[test]
fn a_modern_neutral_profile_still_has_final_protection_volume_and_observations() {
    let profile = super::super::super::dsp_settings::DspSettings::neutral();
    assert!(!profile.effects.active());
    let mut post = prepare_post(&profile, 48000, 0.5)
        .unwrap()
        .expect("modern output stage");
    post.push([0.25, -0.25], 0.5).unwrap();
    assert_eq!(post.pop(), Some([0.125, -0.125]));
    assert_eq!(post.diagnostics().input_frames, 1);
}
