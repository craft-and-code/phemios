import { expect, it } from "vitest";
import {
  defaultSpectrogramSettings,
  parseSpectrogramSettings,
  spectrogramJobSettings,
} from "./spectrogram-settings";
import {
  defaultToolPreferences,
  readToolPreferences,
  saveToolPreferences,
} from "./tool-preferences";
it("round-trips shared drawing choices in the existing portable account preferences", () => {
  const values = new Map<string, string>();
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const spectrogram = {
    width: 1800,
    height: 940,
    palette: "custom" as const,
    colors: [
      [10, 20, 30],
      [230, 240, 250],
    ],
  };
  saveToolPreferences(store, { ...defaultToolPreferences, spectrogram });
  expect(readToolPreferences(store).spectrogram).toEqual(spectrogram);
  expect(spectrogramJobSettings(["spectrogram_preferences_v1"], spectrogram)).toEqual(spectrogram);
  expect(spectrogramJobSettings([], defaultSpectrogramSettings)).toBeUndefined();
  expect(() => spectrogramJobSettings([], spectrogram)).toThrow(/Aède/);
});
it("rejects unbounded allocations, fractional geometry and malformed colours before submission", () => {
  for (const change of [
    { width: 8192, height: 8192 },
    { width: 1 },
    { height: 600.5 },
    { palette: "other" },
    { colors: [] },
    { colors: [[256, 0, 0]] },
  ])
    expect(() => parseSpectrogramSettings({ ...defaultSpectrogramSettings, ...change })).toThrow();
  const clone = parseSpectrogramSettings(defaultSpectrogramSettings);
  clone.colors[0]![0] = 0;
  expect(defaultSpectrogramSettings.colors[0]![0]).toBe(106);
});
