//! Quantize only when an integer sink cannot represent the processed PCM exactly.
use aede_audio::dsp::TpdfQuantizer;
use cpal::{Sample, SizedSample};
pub(super) trait DeviceSample: SizedSample {
    fn from_pcm(value: f32, quantizer: &mut TpdfQuantizer) -> Self;
}
fn exact(value: f32, bits: u32) -> Option<i128> {
    let half = 1_i128 << (bits - 1);
    let scaled = f64::from(value) * half as f64;
    (value.is_finite() && (-1. ..1.).contains(&value) && scaled.fract() == 0.)
        .then_some(scaled as i128)
}
macro_rules! integer {
    ($ty:ty,$method:ident,$bits:literal,$bias:expr) => {
        impl DeviceSample for $ty {
            fn from_pcm(value: f32, q: &mut TpdfQuantizer) -> Self {
                exact(value, $bits).map_or_else(|| q.$method(value), |v| (v + $bias) as Self)
            }
        }
    };
}
integer!(i8, i8, 8, 0);
integer!(i16, i16, 16, 0);
integer!(i32, i32, 32, 0);
integer!(i64, i64, 64, 0);
integer!(u8, u8, 8, 1_i128 << 7);
integer!(u16, u16, 16, 1_i128 << 15);
integer!(u32, u32, 32, 1_i128 << 31);
integer!(u64, u64, 64, 1_i128 << 63);
impl DeviceSample for cpal::I24 {
    fn from_pcm(value: f32, q: &mut TpdfQuantizer) -> Self {
        let raw = exact(value, 24).map_or_else(|| q.i24(value), |v| v as i32);
        Self::from_sample(raw << 8)
    }
}
impl DeviceSample for f32 {
    fn from_pcm(value: f32, _: &mut TpdfQuantizer) -> Self {
        value
    }
}
impl DeviceSample for f64 {
    fn from_pcm(value: f32, _: &mut TpdfQuantizer) -> Self {
        f64::from(value)
    }
}

#[cfg(test)]
#[path = "conversion_tests.rs"]
mod tests;
