import type { ChainBenchmark } from "./audio-chain";
export function benchmarkFixture(id: string): ChainBenchmark {
  return {
    version: 1,
    chainId: id,
    scope: "synthetic_observed_profile",
    signal: "997hz_0.01_peak",
    stages: [
      {
        stage: "chain",
        setupMs: 1,
        processingMs: 2,
        maximumBlockMs: 0.1,
        medianBlockMs: 0.05,
        p95BlockMs: 0.08,
        p99BlockMs: 0.1,
        finishMs: 1,
        blocks: 24,
        inputFrames: 6000,
        outputFrames: 6000,
        audioMs: 125,
        inputBufferBytes: 4096,
      },
    ],
  };
}

export const softwareChainFixture = {
  version: 1,
  scope: "decode_dsp_queue_conversion",
  fixture: "one_second_float64_wav",
  input: { rate: 96000, channels: 6, mask: 63 },
  output: { rate: 96000, channels: 6, mask: 63, sampleFormat: "i32" },
  inputFrames: 96000,
  outputFrames: 96000,
  complete: true,
  setupMs: 1,
  decodeMs: 3,
  dspMs: 12,
  queueConversionMs: 2,
  finishMs: 1,
  wallMs: 19,
  audioMs: 1000,
  blocks: 375,
  medianBlockMs: 0.02,
  p95BlockMs: 0.04,
  p99BlockMs: 0.06,
  maximumBlockMs: 0.08,
  timingScope: "block_times_exclude_packet_decode",
  outputBufferBytes: 4608,
} satisfies NonNullable<ChainBenchmark["softwareChain"]>;
