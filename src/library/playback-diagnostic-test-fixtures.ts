import { idlePlayback } from "./playback-state";
import type { PlaybackDiagnosticInput } from "./playback-diagnostic";
import type { PlaybackEvidence } from "../../packages/ui/playback-evidence";
export function diagnosticInput(): PlaybackDiagnosticInput {
  return {
    source: "Local",
    session: true,
    connectionError: "",
    checking: false,
    state: { ...idlePlayback },
    selectedPolicy: "without-effects",
    normalization: "album",
    playbackSource: "Local",
    playbackError: "",
  };
}
export function diagnosticEvidence(): PlaybackEvidence {
  return {
    version: 1,
    source: null,
    transport: null,
    output: {
      sample_rate: 48000,
      capacity_frames: 24000,
      queued_frames: 0,
      underrun_frames: 0,
      driver_xruns: 0,
    },
  };
}
