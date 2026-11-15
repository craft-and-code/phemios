import { expect, it } from "vitest";
import { parseLyrics, activeLyricIndex, timedLyricCues } from "./lyrics";
it("retains untimed and blank cues and follows seek/pause clock without guessed timing", () => {
  const value = parseLyrics(
    {
      track: "track:one",
      lyrics: {
        source: "lrc",
        synced: true,
        lines: [
          { at_ms: null, text: "Untimed" },
          { at_ms: 1000, text: "Words" },
          { at_ms: 2000, text: "" },
          { at_ms: 1000, text: "Same cue" },
        ],
      },
    },
    "track:one",
  );
  const cues = timedLyricCues(value);
  const time = (position: number) => cues[activeLyricIndex(cues, position)]?.time ?? null;
  expect(time(500)).toBeNull();
  expect(time(1000)).toBe(1000);
  expect(time(2500)).toBe(2000);
  expect(time(1200)).toBe(1000);
  expect(cues.map((cue) => cue.text)).toEqual(["Words\nSame cue", ""]);
  expect(() => parseLyrics({ track: "track:other", lyrics: null }, "track:one")).toThrow();
});

it("shows only the current timed group and clears at empty cues without guessing plain timings", () => {
  const lyrics = {
    source: "sidecar",
    synced: true,
    lines: [
      { at_ms: 1000, text: "First" },
      { at_ms: 1000, text: "Same moment" },
      { at_ms: 2000, text: "" },
      { at_ms: 3000, text: "Last" },
    ],
  };
  const cues = timedLyricCues(lyrics);
  const text = (position: number) => cues[activeLyricIndex(cues, position)]?.text ?? "";
  expect(text(500)).toBe("");
  expect(text(1500)).toBe("First\nSame moment");
  expect(text(2500)).toBe("");
  expect(text(3500)).toBe("Last");
  expect(timedLyricCues({ ...lyrics, synced: false })).toEqual([]);
});
