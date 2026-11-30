import type { AudioChain, AudioObservation } from "./audio-chain";
export function chainFixture(): AudioChain {
  return {
    version: 1,
    live: true,
    state: "playing",
    id: "music/7/1/2",
    route: "catalogue",
    destination: "device",
    policy: "dsp",
    precision: 64,
    effects: ["equalizer", "limiter"],
    input: { rate: 96000, channels: 6, bits: 24 },
    output: { rate: 96000, channels: 6, bits: 32 },
    consumedFrames: 96000,
    health: {
      sample_rate: 96000,
      capacity_frames: 48000,
      queued_frames: 3840,
      underrun_frames: 0,
      driver_xruns: 0,
      device_latency: {
        scope: "driver_callback_to_playback",
        delay_ms: 8,
        callback_frames: 256,
        callback_ms: 256 / 96,
      },
    },
    diagnostics: {
      version: 1,
      stage: "produced_pcm",
      sample_rate: 96000,
      output_channels: 6,
      input_frames: 96000,
      output_frames: 96000,
      input_rms_dbfs: [-18, -19],
      output_rms_dbfs: [-20, -21],
      input_peak_dbfs: [-2, -3],
      output_peak_dbfs: [-3, -4],
      volume_db: 0,
      source_gain_db: 0,
      preventive_headroom_db: -2,
      measured_peak: false,
      guarded_samples: 0,
      limiter_latency_frames: 480,
      convolution_quantum_frames: 1,
      convolution_tail_frames: 0,
      limiter: {
        reduction_db: 0,
        maximum_reduction_db: 1.2,
        input_peak_dbtp: -2,
        output_peak_dbtp: -3,
      },
    },
  };
}
export function observationFixture(): AudioObservation {
  return {
    chain: chainFixture(),
    state: "playing",
    reason: "Flux ouvert observé par le moteur audio.",
  };
}
