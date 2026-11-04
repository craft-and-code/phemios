import { albumDiscLabel } from "./album-format";
import { expect, it } from "vitest";
import { albumFormatLabel, parseAlbumFormats } from "./album-format";
it("presents source format and precision without turning unknown values into a CD default", () => {
  expect(
    albumFormatLabel([{ container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16 }]),
  ).toBe("FLAC · 44,1 kHz / 16 bits");
  expect(
    albumFormatLabel([{ container: "ogg", codec: "flac", sample_rate: 96000, bit_depth: 24 }]),
  ).toBe("OGG (FLAC) · 96 kHz / 24 bits");
  expect(
    albumFormatLabel([{ container: "mp3", codec: "mp3", sample_rate: 48000, bit_depth: null }]),
  ).toBe("MP3 · 48 kHz");
  expect(
    albumFormatLabel([{ container: "flac", codec: "flac", sample_rate: null, bit_depth: null }]),
  ).toBe("FLAC");
  expect(albumFormatLabel(undefined)).toBe("");
});
it("keeps mixed rates and depths paired instead of collapsing them to an invented best resolution", () => {
  const rows = [
    { container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 24 },
    { container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 16 },
  ];
  expect(albumFormatLabel(rows)).toBe("FLAC · 44,1 kHz / 24 bits ; FLAC · 96 kHz / 16 bits");
});
it("refuses corrupt summaries and retains unknown source facts", () => {
  const row = { container: "wav", codec: "pcm", sample_rate: null, bit_depth: null };
  expect(parseAlbumFormats([row])).toEqual([row]);
  for (const invalid of [
    null,
    {},
    [null],
    [{ ...row, container: "bad\nlabel" }],
    [{ ...row, bit_depth: 1.5 }],
    [{ ...row, sample_rate: 0 }],
    Array(4097).fill(row),
  ])
    expect(() => parseAlbumFormats(invalid)).toThrow();
});

it("labels only known multi-disc editions", () => {
  expect(albumDiscLabel(undefined)).toBe("");
  expect(albumDiscLabel(0)).toBe("");
  expect(albumDiscLabel(1)).toBe("");
  expect(albumDiscLabel(3)).toBe("3 CD");
});
