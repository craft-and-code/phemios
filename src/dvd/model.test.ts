import { expect, it } from "vitest";
import { dvdSelection, type DvdSelection } from "./model";
function fixture(): DvdSelection {
  return {
    token: "00000000000000000000000000000001",
    media: {
      name: "Example concert",
      status: "playing",
      positionMs: 1,
      durationMs: 10,
      title: 1,
      titles: 2,
      chapter: 0,
      chapters: 1,
      audio: 1,
      subtitle: -1,
      audios: [],
      subtitles: [],
      error: "",
      audioFormat: { sampleRate: 48000, channelMask: 0x60f, decodedBits: 32, epoch: 7 },
      audioOutput: {
        sampleRate: 48000,
        channels: 2,
        deviceChannels: 2,
        bits: 24,
        stereoDownmix: true,
        sourceEpoch: 7,
      },
    },
  };
}
it("accepts actual stereo adaptation and unchanged surround output facts", () => {
  const state = fixture();
  expect(dvdSelection(state)).toBe(state);
  state.media.audioOutput = {
    ...state.media.audioOutput!,
    channels: 6,
    deviceChannels: 6,
    stereoDownmix: false,
  };
  expect(dvdSelection(state)).toBe(state);
});
it("refuses stale, resampled, narrowed or contradictory output claims", () => {
  for (const patch of [
    { sourceEpoch: 6 },
    { sampleRate: 44100 },
    { bits: 16 },
    { channels: 1 },
    { deviceChannels: 1 },
    { stereoDownmix: "yes" },
  ]) {
    const state = fixture();
    Object.assign(state.media.audioOutput!, patch);
    expect(() => dvdSelection(state)).toThrow("Sortie audio DVD invalide.");
  }
});
