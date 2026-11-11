import { expect, it } from "vitest";
import { hasCustomDspSettings } from "./playback-profile";
import { defaultDspSettings, parseDspSettings, parseNativeDspSettings } from "./audio-preferences";
it("keeps global settings distinct from unchanged defaults and full saved profiles", () => {
  expect(hasCustomDspSettings(defaultDspSettings, null)).toBe(false);
  expect(hasCustomDspSettings({ ...defaultDspSettings, bass: 3 }, null)).toBe(true);
  expect(
    hasCustomDspSettings(defaultDspSettings, JSON.stringify({ impulse: { samples: [1] } })),
  ).toBe(true);
});
it("projects shared native metadata without weakening private preference validation", () => {
  const shared = {
    ...defaultDspSettings,
    version: 1,
    processing: "shared",
    equalizer_compensation: true,
  };
  expect(parseNativeDspSettings(shared)).toEqual(defaultDspSettings);
  expect(() => parseDspSettings(shared)).toThrow();
  for (const change of [
    { version: 2 },
    { processing: "other" },
    { equalizer_compensation: "yes" },
    { unexpected: 1 },
  ])
    expect(() => parseNativeDspSettings({ ...shared, ...change })).toThrow();
});
it("does not mark a canonical default document as a customized DSP", () => {
  const neutral = JSON.stringify({ version: 1, processing: "shared", ...defaultDspSettings });
  expect(hasCustomDspSettings(defaultDspSettings, neutral)).toBe(false);
});
