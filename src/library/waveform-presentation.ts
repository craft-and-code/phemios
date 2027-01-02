import { createMemo, type Accessor } from "solid-js";
import type { PlaybackState } from "./playback-state";
import { waveformPath, type Waveform } from "./waveform";
export interface WaveformResult {
  reference: string;
  waveform?: Waveform;
  error?: string;
}
/** A restored idle source has a displayable cursor; an empty or terminal player does not. */
export function waveformReference(state: Pick<PlaybackState, "status" | "reference">): string {
  return state.reference.startsWith("track:") &&
    ["idle", "playing", "paused", "connecting"].includes(state.status)
    ? state.reference
    : "";
}
/** Separate immutable envelope geometry from clock/seek updates; never draw a previous track's data. */
export function createWaveformPresentation(
  state: Accessor<PlaybackState>,
  latest: Accessor<WaveformResult | undefined>,
  draw = waveformPath,
) {
  const reference = createMemo(() => waveformReference(state()));
  const current = createMemo(() => {
    const value = latest();
    return reference() && value?.reference === reference() ? value : undefined;
  });
  return createMemo(() => {
    const row = current();
    return {
      path: row?.waveform ? draw(row.waveform) : "",
      // A CD envelope grows during playback; its missing part still needs a line.
      complete: !!row?.waveform && !row.waveform.peaks.includes(null),
      error: row?.error ?? "",
      duration_ms: row?.waveform?.duration_ms ?? 0,
    };
  });
}
