import { expect, it, vi } from "vitest";
import { createPlaybackMeterPreference } from "./playback-meter-preference";

it("defaults to RMS, restores a saved PPM mode and retains it if storage refuses an edit", () => {
  let saved: string | null = null;
  const storage = {
    getItem: () => saved,
    setItem: vi.fn((_key: string, value: string) => (saved = value)),
  };
  const first = createPlaybackMeterPreference(storage);
  expect(first.mode()).toBe("rms-peak");
  first.choose("ppm-iia");
  const reopened = createPlaybackMeterPreference(storage);
  expect(reopened.mode()).toBe("ppm-iia");
  reopened.choose("ppm-i");
  expect(storage.setItem).toHaveBeenCalledOnce();
  storage.setItem.mockImplementation(() => {
    throw Error("Quota");
  });
  reopened.choose("ppm-iib");
  expect(reopened.mode()).toBe("ppm-iia");
  expect(reopened.error()).toBeTruthy();
});
