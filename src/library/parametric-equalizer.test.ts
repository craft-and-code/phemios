import { expect, it } from "vitest";
import {
  changeEqualizerBand,
  defaultEqualizerSettings,
  parseEqualizerSettings,
  resizeEqualizer,
} from "./parametric-equalizer";
import { parseAudioPreferences } from "./audio-preferences";
it("starts bypassed at eight bands and preserves hidden corrections across count changes", () => {
  let profile = resizeEqualizer(defaultEqualizerSettings(), 32);
  profile = changeEqualizerBand(profile, 15, { gain_db: -4, frequency_hz: 120 });
  const smaller = resizeEqualizer(profile, 8);
  expect(smaller.band_count).toBe(8);
  expect(smaller.bands[15]).toEqual(profile.bands[15]);
  expect(resizeEqualizer(smaller, 16).bands[15]?.gain_db).toBe(-4);
  expect(defaultEqualizerSettings().enabled).toBe(false);
  for (const count of [1, 8, 10, 16, 32])
    expect(resizeEqualizer(smaller, count).band_count).toBe(count);
});
it("copies nested private state and retains all bands in account preferences", () => {
  const eq = defaultEqualizerSettings();
  const dsp = { normalize: "album", bass: 0, treble: 0, preamp: 0, equalizer: eq };
  const parsed = parseAudioPreferences(
    JSON.stringify({ crossfadeMs: 0, repeat: "off", policy: "dsp", dsp }),
  );
  expect(parsed.dsp?.equalizer).toEqual(eq);
  const copy = parseEqualizerSettings(eq);
  copy.bands[0]!.gain_db = 6;
  expect(eq.bands[0]!.gain_db).toBe(0);
});
it("clears only an inapplicable gain when changing shape", () => {
  const p = changeEqualizerBand(defaultEqualizerSettings(), 0, { gain_db: 6 });
  const next = changeEqualizerBand(p, 0, { kind: "high_pass" });
  expect(next.bands[0]?.gain_db).toBe(0);
  expect(next.bands[1]).toEqual(p.bands[1]);
  expect(p.bands[0]?.gain_db).toBe(6);
});
it("rejects corrupt retained bands instead of silently repairing them", () => {
  for (const patch of [
    { band_count: 0 },
    { band_count: 33 },
    { band_count: 1.5 },
    { bands: [] },
    { enabled: "true" },
    { unknown: 1 },
  ])
    expect(() => parseEqualizerSettings({ ...defaultEqualizerSettings(), ...patch })).toThrow();
  for (const patch of [
    { frequency_hz: NaN },
    { frequency_hz: 96001 },
    { q: 0 },
    { q: 21 },
    { gain_db: 25 },
    { kind: "unknown" },
    { enabled: null },
    { unknown: 1 },
    { kind: "notch", gain_db: 1 },
  ]) {
    const p = defaultEqualizerSettings();
    Object.assign(p.bands[0]!, patch);
    expect(() => parseEqualizerSettings(p)).toThrow();
  }
  expect(() => resizeEqualizer(defaultEqualizerSettings(), 0)).toThrow();
  expect(() => changeEqualizerBand(defaultEqualizerSettings(), 8, { gain_db: 1 })).toThrow();
});

it("rejects holes in retained bands before they can reach the editor", () => {
  const profile = defaultEqualizerSettings();
  delete profile.bands[0];
  expect(() => parseEqualizerSettings(profile)).toThrow();
});
