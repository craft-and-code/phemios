import { expect, it } from "vitest";
import { playbackTransport } from "./playback-transport";
import { idlePlayback } from "./playback-state";
it("labels the admitted DoP source and carrier separately without relabelling PCM or a desired policy", () => {
  for (const source_rate of [2822400, 5644800, 11289600, 22579200]) {
    const state = {
      ...idlePlayback,
      status: "playing" as const,
      transport: "dop" as const,
      source_rate,
      sample_rate: source_rate / 16,
    };
    expect(playbackTransport(state)).toContain(`DSD${source_rate / 44100}`);
    expect(playbackTransport(state)).toContain(`${source_rate / 16} Hz`);
    for (const change of [
      { transport: "pcm" as const },
      { status: "idle" as const },
      { source_rate: null },
      { sample_rate: 48000 },
    ])
      expect(playbackTransport({ ...state, ...change })).toBe("");
  }
});
