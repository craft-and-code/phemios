use super::*;
#[test]
fn representable_pcm_and_float_sinks_retain_identity_and_integer_endpoints_are_bounded() {
    let mut q = TpdfQuantizer::new();
    for raw in [-32768_i16, -123, 0, 123, 32767] {
        let sample = f32::from(raw) / 32768.;
        assert_eq!(i16::from_pcm(sample, &mut q), raw);
        assert_eq!(
            u16::from_pcm(sample, &mut q),
            (i32::from(raw) + 32768) as u16
        );
        assert_eq!(f32::from_pcm(sample, &mut q).to_bits(), sample.to_bits());
        assert_eq!(f64::from_pcm(sample, &mut q), f64::from(sample));
    }
    assert_eq!(i64::from_pcm(-1., &mut q), i64::MIN);
    assert_eq!(i64::from_pcm(1., &mut q), i64::MAX);
    assert_eq!(u64::from_pcm(-1., &mut q), 0);
    assert_eq!(u64::from_pcm(1., &mut q), u64::MAX);
    assert_eq!(
        cpal::I24::from_pcm(-1., &mut q).to_sample::<i32>(),
        i32::MIN
    );
    assert_eq!(
        cpal::I24::from_pcm(1., &mut q).to_sample::<i32>(),
        0x7fffff00
    );
}
#[test]
fn reduced_precision_dither_sequence_does_not_restart_at_callback_boundaries() {
    let input = vec![0.25 / 32768.; 30000];
    let render = |block| {
        let mut q = TpdfQuantizer::new();
        input
            .chunks(block)
            .flat_map(|part| {
                part.iter()
                    .map(|v| i16::from_pcm(*v, &mut q))
                    .collect::<Vec<_>>()
            })
            .collect::<Vec<_>>()
    };
    assert_eq!(render(127), render(4096));
}
