import { expect, it } from "vitest";
import { tagPlaybackAction } from "./playback";
it("pauses the exact playing row, resumes it when paused and starts every other source", () => {
  expect(tagPlaybackAction("track:one", "track:one", "playing")).toBe("pause");
  expect(tagPlaybackAction("video:one", "video:one", "paused")).toBe("resume");
  for (const status of ["playing", "paused", "stopped", "error", "connecting"]) {
    expect(tagPlaybackAction("track:two", "track:one", status)).toBe("play");
  }
  expect(tagPlaybackAction("track:one", "track:one", "stopped")).toBe("play");
});
