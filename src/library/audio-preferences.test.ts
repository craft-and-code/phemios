import { describe, it, expect } from "vitest";
import { parseAudioPreferences } from "./audio-preferences";
describe("retained audio policies", () => {
  it("keeps a disabled default and exact user policies", () => {
    expect(parseAudioPreferences(null)).toEqual({
      crossfadeMs: 0,
      repeat: "off",
      policy: "without-effects",
      volume: 0.5,
    });
    expect(
      parseAudioPreferences('{"crossfadeMs":2500,"repeat":"all","policy":"dsp"}').crossfadeMs,
    ).toBe(2500);
  });
  it("rejects corrupt or unbounded settings without replacing storage", () => {
    for (const ms of [-1, 10001, 1.5, "2500", null])
      expect(() =>
        parseAudioPreferences(JSON.stringify({ crossfadeMs: ms, repeat: "off", policy: "dsp" })),
      ).toThrow();
    expect(() =>
      parseAudioPreferences('{"crossfadeMs":0,"repeat":"random","policy":"dsp"}'),
    ).toThrow();
  });
});

it("migrates old audio preferences and rejects invalid retained volumes", () => {
  const old = { crossfadeMs: 0, repeat: "off", policy: "without-effects" };
  expect(parseAudioPreferences(JSON.stringify(old)).volume).toBe(0.5);
  expect(parseAudioPreferences(JSON.stringify({ ...old, volume: 0 })).volume).toBe(0);
  for (const volume of [-0.1, 1.01, "0.5", null])
    expect(() => parseAudioPreferences(JSON.stringify({ ...old, volume }))).toThrow();
});

it("retains validated DSP profiles while accepting older profiles without DSP settings", () => {
  const profile = { normalize: "track", bass: 6, treble: -3, preamp: -2 };
  const base = { crossfadeMs: 0, repeat: "off", policy: "dsp", volume: 0.5 };
  expect(parseAudioPreferences(JSON.stringify({ ...base, dsp: profile })).dsp).toEqual(profile);
  for (const dsp of [
    { ...profile, bass: 13 },
    { ...profile, normalize: "auto" },
    { ...profile, unknown: true },
    null,
  ])
    expect(() => parseAudioPreferences(JSON.stringify({ ...base, dsp }))).toThrow();
});

it("retains optional protection and crossfeed while refusing unbounded effects or embedded IR paths", () => {
  const profile = {
    normalize: "album",
    bass: 0,
    treble: 0,
    preamp: 0,
    true_peak: true,
    ceiling_db: -1,
    crossfeed: 0.5,
  };
  const base = { crossfadeMs: 0, repeat: "off", policy: "dsp", volume: 0.5 };
  expect(parseAudioPreferences(JSON.stringify({ ...base, dsp: profile })).dsp).toEqual(profile);
  for (const change of [
    { true_peak: "true" },
    { ceiling_db: 0 },
    { ceiling_db: -25 },
    { crossfeed: 1.01 },
    { crossfeed: -0.1 },
    { impulse: "private.wav" },
  ])
    expect(() =>
      parseAudioPreferences(JSON.stringify({ ...base, dsp: { ...profile, ...change } })),
    ).toThrow();
});

it("keeps the explicit ALAC order assumption and refuses malformed values", () => {
  expect(parseAudioPreferences(null).assumeAlacLayout ?? false).toBe(false);
  const base = { volume: 0.5, crossfadeMs: 0, repeat: "off", policy: "without-effects" };
  expect(
    parseAudioPreferences(JSON.stringify({ ...base, assumeAlacLayout: true })).assumeAlacLayout,
  ).toBe(true);
  for (const value of [null, "true", 1, {}, []])
    expect(() =>
      parseAudioPreferences(JSON.stringify({ ...base, assumeAlacLayout: value })),
    ).toThrow();
});

it("retains zero and bounded PCM ramps while keeping legacy defaults", () => {
  const base = { volume: 0.5, crossfadeMs: 0, repeat: "off", policy: "without-effects" };
  expect(parseAudioPreferences(null).rampMs ?? 5).toBe(5);
  for (const rampMs of [0, 5, 100])
    expect(parseAudioPreferences(JSON.stringify({ ...base, rampMs })).rampMs).toBe(rampMs);
  for (const rampMs of [null, -1, 101, 1.5, "5", {}, []])
    expect(() => parseAudioPreferences(JSON.stringify({ ...base, rampMs }))).toThrow();
});

it("retains only the three native DSD listening clocks with a legacy 88.2 kHz default", () => {
  const base = { crossfadeMs: 0, repeat: "off", policy: "without-effects", volume: 0.5 };
  expect(parseAudioPreferences(JSON.stringify(base)).dsdPcmRate ?? 88200).toBe(88200);
  for (const dsdPcmRate of [88200, 176400, 352800])
    expect(parseAudioPreferences(JSON.stringify({ ...base, dsdPcmRate })).dsdPcmRate).toBe(
      dsdPcmRate,
    );
  for (const dsdPcmRate of [null, "176400", 192000, -1, {}, []])
    expect(() => parseAudioPreferences(JSON.stringify({ ...base, dsdPcmRate }))).toThrow();
});

it("keeps album loudness measurement opt-in and rejects malformed values", () => {
  const base = parseAudioPreferences(null);
  expect(parseAudioPreferences(null).measureAlbumNormalization ?? false).toBe(false);
  for (const enabled of [true, false])
    expect(
      parseAudioPreferences(JSON.stringify({ ...base, measureAlbumNormalization: enabled }))
        .measureAlbumNormalization,
    ).toBe(enabled);
  for (const value of [null, "true", 0, [], {}])
    expect(() =>
      parseAudioPreferences(JSON.stringify({ ...base, measureAlbumNormalization: value })),
    ).toThrow();
});
