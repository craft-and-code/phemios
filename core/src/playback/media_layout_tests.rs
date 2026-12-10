use super::*;
#[test]
fn dvd_adaptation_keeps_compatible_surround_and_requires_an_explicit_stereo_opt_in() {
    for mask in [0x3f, 0x60f, 0x63f] {
        let input = PcmFormat::with_layout(48000, ChannelLayout::Mask(mask)).unwrap();
        assert!(output(input, 2, false).is_err());
        assert_eq!(output(input, 2, true).unwrap(), ChannelLayout::STEREO);
        assert_eq!(
            output(input, usize::from(input.channels()), true).unwrap(),
            input.layout()
        );
        assert_eq!(output(input, 8, true).unwrap(), ChannelLayout::Mask(0x63f));
    }
}
#[test]
fn adapted_stereo_can_use_the_front_pair_of_a_wider_interface() {
    let input = PcmFormat::with_layout(96000, ChannelLayout::Mask(0x60f)).unwrap();
    assert_eq!(output(input, 4, true).unwrap(), ChannelLayout::STEREO);
    assert!(output(input, 1, true).is_err());
    assert!(output(input, 9, true).is_err());
}
