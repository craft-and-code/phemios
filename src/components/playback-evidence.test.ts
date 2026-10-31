import { expect, it } from "vitest";
import { parsePlaybackEvidence } from "../../packages/ui/playback-evidence";
it("keeps transport proof scoped before DSP and rejects impossible queue snapshots", () => {
  const value = {
    version: 1,
    source: null,
    transport: {
      algorithm: "sha256",
      scope: "received_f32le_before_client_dsp",
      status: "verified",
      epoch: 2,
      frames: 1,
      actual: "0".repeat(64),
      expected: "0".repeat(64),
    },
    output: {
      sample_rate: 48000,
      capacity_frames: 24000,
      queued_frames: 100,
      underrun_frames: 0,
      driver_xruns: 1,
    },
  };
  expect(parsePlaybackEvidence(value)?.transport?.status).toBe("verified");
  expect(parsePlaybackEvidence(undefined)).toBeNull();
  expect(() =>
    parsePlaybackEvidence({ ...value, transport: { ...value.transport, scope: "after_dsp" } }),
  ).toThrow();
  expect(() =>
    parsePlaybackEvidence({ ...value, output: { ...value.output, queued_frames: 24001 } }),
  ).toThrow();
  expect(() =>
    parsePlaybackEvidence({ ...value, transport: { ...value.transport, actual: "bad" } }),
  ).toThrow();
});
