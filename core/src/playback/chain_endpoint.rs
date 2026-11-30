//! Device-open facts shared with the isolated real-callback profiling harness.
use serde_json::Value;
#[derive(Clone)]
pub(crate) struct Endpoint {
    pub revision: u64,
    pub rate: u32,
    pub channels: usize,
    pub bits: u16,
    pub sample_format: Option<cpal::SampleFormat>,
    pub kind: &'static str,
    pub health: Value,
    pub consumed: u64,
}
