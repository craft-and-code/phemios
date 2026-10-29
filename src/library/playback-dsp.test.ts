import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { activateInterfaceProfile, interfacePreferences } from "./account-preferences";
import { defaultDspSettings, audioPreferenceKey } from "./audio-preferences";
import { idlePlayback } from "./playback-state";
import {
  playbackControl,
  playbackStart,
  playbackState,
  playbackImportImpulse,
} from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  playbackControl: vi.fn(),
  playbackImportImpulse: vi.fn(),
  playbackStart: vi.fn(),
  playbackState: vi.fn(),
  playbackOutputs: vi.fn(),
  requestAede: vi.fn(),
}));
const album = {
  reference: "release:one",
  title: "Release",
  artist: null,
  year: null,
  compilation: false,
  tags: [],
};
const tracks = [{ reference: "track:one", title: "Track", duration_ms: 5000, analyses: [] }];
const native = { native: () => true, allowed: () => true };
const settings = { normalize: "track" as const, bass: 3, treble: -2, preamp: -4 };
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
  vi.mocked(playbackState).mockResolvedValue({
    ...idlePlayback,
    status: "playing",
    reference: "track:one",
    total: 1,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function player(ready = () => true, isNative = true) {
  return createPlayback(
    ready,
    undefined,
    undefined,
    undefined,
    undefined,
    isNative ? native : undefined,
  );
}
it("waits for the complete native DSP profile before starting music", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.chooseDsp(settings);
    expect(p.dsp()).toEqual(settings);
    expect(JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).dsp).toEqual(settings);
    vi.mocked(playbackControl).mockClear();
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementation((command) =>
      command === "dsp_settings"
        ? new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          })
        : Promise.resolve(idlePlayback),
    );
    const starting = p.start(tracks, album, "Artist");
    try {
      await vi.waitFor(() => expect(release).toBeTypeOf("function"));
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackControl).toHaveBeenCalledWith("dsp_settings", settings);
      release();
      await starting;
      expect(playbackStart).toHaveBeenCalledOnce();
    } finally {
      release();
      await starting;
      dispose();
    }
  });
});
it("coalesces a complete profile and restores the last acknowledged choice on refusal", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    let release!: () => void;
    vi.mocked(playbackControl)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          }),
      )
      .mockRejectedValueOnce(Error("DSP refused"));
    const choosing = p.chooseDsp(settings);
    try {
      await p.chooseDsp({ ...settings, bass: 6 });
      await p.chooseDsp({ ...settings, bass: 8 });
      expect(p.dsp().bass).toBe(8);
      release();
      await choosing;
      expect(playbackControl).toHaveBeenCalledTimes(2);
      expect(p.dsp()).toEqual(settings);
      expect(p.error()).toBe("DSP refused");
    } finally {
      release();
      await choosing;
      dispose();
    }
  });
});
it("retires a pending profile write without overwriting another account", async () => {
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first", (values) => values);
    const p = player();
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(idlePlayback);
        }),
    );
    const choosing = p.chooseDsp(settings);
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    try {
      release();
      await choosing;
      expect(p.dsp()).toEqual(defaultDspSettings);
      expect(interfacePreferences.getItem(audioPreferenceKey)).toBeNull();
    } finally {
      dispose();
    }
  });
});
it("keeps offline choices local and browser output sends no native DSP command", async () => {
  await createRoot(async (dispose) => {
    const offline = player(() => false);
    await offline.chooseDsp(settings);
    expect(playbackControl).not.toHaveBeenCalled();
    expect(offline.dsp()).toEqual(settings);
    dispose();
  });
  await createRoot(async (dispose) => {
    const web = player(() => true, false);
    await web.chooseDsp({ ...settings, bass: 9 });
    await web.start(tracks, album, "Artist");
    expect(playbackControl).not.toHaveBeenCalledWith("dsp_settings", expect.anything());
    dispose();
  });
});

it("discards a late impulse dialog result after account retirement", async () => {
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first", (values) => values);
    const p = player();
    await p.choosePolicy("dsp");
    let release!: (value: boolean) => void;
    vi.mocked(playbackImportImpulse).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const selecting = p.importImpulse();
    expect(playbackImportImpulse).toHaveBeenCalledOnce();
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    release(true);
    await selecting;
    expect(p.state().convolution).toBeUndefined();
    expect(p.busy()).toBe(false);
    dispose();
  });
});

it("refreshes admitted impulse settings through the source-qualified playback state route", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    vi.mocked(playbackImportImpulse).mockResolvedValue(true);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      reference: "remote:track:one",
      total: 1,
      status: "playing",
      convolution: { sample_rate: 48000, channels: 1, frames: 3 },
    });
    await p.importImpulse();
    expect(p.state().reference).toBe("remote:track:one");
    expect(p.state().convolution?.frames).toBe(3);
    expect(p.error()).toBe("");
    dispose();
  });
});
