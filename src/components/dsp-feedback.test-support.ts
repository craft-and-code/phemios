import type { DspFeedback } from "../../packages/ui/dsp-feedback";
/** Synthetic observer transport; amplitudes are computed only in Rust. */
export const feedback = (): DspFeedback => ({
  version: 1,
  stage: "produced_pcm",
  sample_rate: 48000,
  input_frames: 1000,
  output_frames: 1000,
  input_rms_dbfs: [-20, -20],
  output_rms_dbfs: [-24, -24],
  input_peak_dbfs: [-4, -4],
  output_peak_dbfs: [-8, -8],
  volume_db: -6,
  source_gain_db: -2,
  preventive_headroom_db: -1,
  measured_peak: true,
  guarded_samples: 0,
  limiter_latency_frames: 304,
  convolution_quantum_frames: 1,
  convolution_tail_frames: 0,
  limiter: { reduction_db: 2, maximum_reduction_db: 3, input_peak_dbtp: -2, output_peak_dbtp: -4 },
});
