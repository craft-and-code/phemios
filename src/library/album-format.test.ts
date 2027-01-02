import { expect, it } from "vitest";
import {
  albumDiscLabel,
  albumFormatBadges,
  albumFormatLabel,
  parseAlbumFormats,
} from "./album-format";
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

it("labels source resolution without calling lossy, unknown or mixed files CD quality", () => {
  const row = (
    codec: string,
    sample_rate: number | null,
    bit_depth: number | null,
    container = codec,
  ) => ({ container, codec, sample_rate, bit_depth });
  const quality = (value: ReturnType<typeof row>) =>
    albumFormatBadges([value]).find((badge) => badge.kind === "quality")?.label;
  expect(quality(row("flac", 44100, 16))).toBe("Qualité CD");
  expect(quality(row("flac", 44100, 24))).toBe("Hi-Res");
  expect(quality(row("pcm", 96000, 16, "wav"))).toBe("Hi-Res");
  expect(quality(row("aac", 96000, 24, "m4a"))).toBe("Avec perte");
  expect(quality(row("eac3", 48000, null, "mp4"))).toBe("Avec perte");
  expect(quality(row("ac3", 48000, null, "matroska"))).toBe("Avec perte");
  expect(quality(row("pcm", 96000, 24, "bluray"))).toBe("Hi-Res");
  expect(quality(row("flac", null, null))).toBeUndefined();
  expect(albumFormatBadges([row("alac", 44100, 16, "m4a")])[0]?.label).toBe("M4A (ALAC)");
  expect(quality(row("dsd", 2822400, 1, "dsf"))).toBe("DSD64");
  expect(quality(row("dsd", 5644800, 1, "iso"))).toBe("DSD128");
  expect(
    albumFormatBadges([row("flac", 44100, 16), row("flac", 96000, 24)])
      .filter((badge) => badge.kind === "quality")
      .map((badge) => badge.label),
  ).toEqual(["Qualité CD", "Hi-Res"]);
  expect(quality(row("dsd", 3072000, 1, "dsf"))).toBe("DSD64");
  expect(quality(row("pcm_s24le", 96000, 24, "wav"))).toBe("Hi-Res");
  expect(albumFormatBadges([row("mp3", 44100, null, "")])[0]?.label).toBe("MP3");
  expect(albumFormatBadges(undefined)).toEqual([]);
});

it("shows identical album badges once and retains every distinct resolution in the tooltip", () => {
  const flac = { container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 };
  const otherRate = { ...flac, sample_rate: 192000 };
  const cd = { ...flac, sample_rate: 44100, bit_depth: 16 };
  const wav = { ...flac, container: "wav", codec: "pcm" };
  expect(albumFormatBadges([flac, otherRate, flac, cd, wav])).toEqual([
    {
      label: "FLAC",
      kind: "format",
      tone: "muted",
      detail: "FLAC · 96 kHz / 24 bits ; FLAC · 192 kHz / 24 bits ; FLAC · 44,1 kHz / 16 bits",
    },
    { label: "WAV", kind: "format", tone: "muted", detail: "WAV · 96 kHz / 24 bits" },
    {
      label: "Hi-Res",
      kind: "quality",
      tone: "quality",
      detail: "FLAC · 96 kHz / 24 bits ; FLAC · 192 kHz / 24 bits ; WAV · 96 kHz / 24 bits",
    },
    { label: "Qualité CD", kind: "quality", tone: "clean", detail: "FLAC · 44,1 kHz / 16 bits" },
  ]);
});

it("renders each format and quality only once across mixed source tuples", () => {
  const formats = [
    { container: "flac", codec: "flac", sample_rate: 48000, bit_depth: 16 },
    { container: "flac", codec: "flac", sample_rate: 48000, bit_depth: 24 },
    { container: "wav", codec: "pcm", sample_rate: 44100, bit_depth: 24 },
    { container: "wav", codec: "pcm", sample_rate: 192000, bit_depth: 24 },
  ];
  const badges = albumFormatBadges(formats);
  expect(badges.map((badge) => badge.label)).toEqual(["FLAC", "WAV", "PCM", "Hi-Res"]);
  expect(badges.find((badge) => badge.label === "FLAC")?.detail).toContain("48 kHz / 16 bits");
  expect(badges.find((badge) => badge.label === "FLAC")?.detail).toContain("48 kHz / 24 bits");
  expect(badges.find((badge) => badge.label === "Hi-Res")?.detail).not.toContain("16 bits");
});
