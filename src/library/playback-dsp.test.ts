import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { activateInterfaceProfile, interfacePreferences } from "./account-preferences";
import {
  defaultAudioPreferences,
  defaultDspSettings,
  audioPreferenceKey,
} from "./audio-preferences";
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

it("persists ALAC assumptions independently of DSP and applies them before playback", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    expect(p.assumeAlacLayout()).toBe(false);
    await p.chooseAssumeAlacLayout(true);
    expect(p.assumeAlacLayout()).toBe(true);
    expect(p.policy()).toBe("without-effects");
    expect(p.dsp()).toEqual(defaultDspSettings);
    expect(JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).assumeAlacLayout).toBe(
      true,
    );
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("assume_alac_layout", true);
    expect(playbackStart).toHaveBeenCalled();
    dispose();
  });
});
it("rolls back a refused ALAC setting without changing the saved preference", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.chooseAssumeAlacLayout(true);
    vi.mocked(playbackControl).mockRejectedValueOnce(Error("unavailable"));
    await p.chooseAssumeAlacLayout(false);
    expect(p.assumeAlacLayout()).toBe(true);
    expect(JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).assumeAlacLayout).toBe(
      true,
    );
    expect(p.error()).toContain("unavailable");
    dispose();
  });
});

it("clears the previous account's ALAC assumption when the new audio preferences are invalid", async () => {
  vi.stubGlobal("window", new EventTarget());
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first", (values) => values);
    const p = player();
    await p.chooseAssumeAlacLayout(true);
    activateInterfaceProfile("second", (values) => values);
    const invalid = '{"assumeAlacLayout":"true"}';
    interfacePreferences.setItem(audioPreferenceKey, invalid);
    window.dispatchEvent(new Event("phemios-settings-loaded"));
    expect(p.assumeAlacLayout()).toBe(false);
    expect(p.error()).not.toBe("");
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBe(invalid);
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("assume_alac_layout", false);
    dispose();
  });
});

it("keeps PCM ramps independent of DSP and restores an acknowledged choice on refusal", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    expect(p.rampMs()).toBe(5);
    await p.chooseRampMs(0);
    expect(p.rampMs()).toBe(0);
    expect(p.policy()).toBe("without-effects");
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("ramp_ms", 0);
    vi.mocked(playbackControl).mockRejectedValueOnce(Error("ramp refused"));
    await p.chooseRampMs(100);
    expect(p.rampMs()).toBe(0);
    expect(JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).rampMs).toBe(0);
    expect(p.error()).toBe("ramp refused");
    dispose();
  });
});
it("retires late PCM ramp writes on account replacement", async () => {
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
    const choosing = p.chooseRampMs(100);
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    release();
    await choosing;
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBeNull();
    dispose();
  });
});

it("captures a DSD listening clock for future visits and restores the acknowledged setting after refusal", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    expect(p.dsdPcmRate()).toBe(88200);
    await p.chooseDsdPcmRate(176400);
    expect(p.dsdPcmRate()).toBe(176400);
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("dsd_pcm_rate", 176400);
    vi.mocked(playbackControl).mockRejectedValueOnce(Error("profile unavailable"));
    await p.chooseDsdPcmRate(352800);
    expect(p.dsdPcmRate()).toBe(176400);
    expect(p.error()).toContain("profile unavailable");
    dispose();
  });
});

it("does not send a DSD preference after an account changed during ALAC configuration", async () => {
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first", (values) => values);
    const p = player();
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementation((command) =>
      command === "assume_alac_layout"
        ? new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          })
        : Promise.resolve(idlePlayback),
    );
    const starting = p.start(tracks, album, "Artist");
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    release();
    await starting;
    expect(
      vi.mocked(playbackControl).mock.calls.filter(([command]) => command === "dsd_pcm_rate"),
    ).toEqual([]);
    dispose();
  });
});
it("retires late DSD profile preference writes when accounts change", async () => {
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
    const choosing = p.chooseDsdPcmRate(352800);
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    release();
    await choosing;
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBeNull();
    dispose();
  });
});

it("does not inherit another account's DSP, overlap or volume when new audio preferences are corrupt", async () => {
  vi.stubGlobal("window", new EventTarget());
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first", (values) => values);
    interfacePreferences.setItem(
      audioPreferenceKey,
      JSON.stringify({
        ...defaultAudioPreferences,
        policy: "dsp",
        dsp: settings,
        repeat: "all",
        crossfadeMs: 2500,
        volume: 0.1,
        dsdPcmRate: 352800,
        assumeAlacLayout: true,
        rampMs: 100,
      }),
    );
    const p = player();
    expect(p.dsp()).toEqual(settings);
    expect(p.crossfade()).toBe(2500);
    expect(p.state().volume).toBe(0.1);
    activateInterfaceProfile("second", (values) => values);
    p.reset();
    const invalid = JSON.stringify({ ...defaultAudioPreferences, dsdPcmRate: 192000 });
    interfacePreferences.setItem(audioPreferenceKey, invalid);
    window.dispatchEvent(new Event("phemios-settings-loaded"));
    expect(p.dsp()).toEqual(defaultDspSettings);
    expect(p.crossfade()).toBe(0);
    expect(p.state().volume).toBe(0.5);
    expect(p.policy()).toBe("without-effects");
    expect(p.dsdPcmRate()).toBe(88200);
    expect(p.assumeAlacLayout()).toBe(false);
    expect(p.rampMs()).toBe(5);
    expect(p.error()).not.toBe("");
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBe(invalid);
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("dsp_settings", defaultDspSettings);
    expect(playbackControl).toHaveBeenCalledWith("crossfade", 0);
    expect(playbackControl).toHaveBeenCalledWith("repeat", "off");
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBe(invalid);
    dispose();
  });
});

it.each(["reset", "revoke"] as const)(
  "restores acknowledged native choices when %s retires a pending setting",
  async (retire) => {
    for (const choice of ["dsd", "alac", "ramp"] as const) {
      await createRoot(async (dispose) => {
        const p = player();
        let release!: () => void;
        vi.mocked(playbackControl).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              release = () => resolve(idlePlayback);
            }),
        );
        const pending =
          choice === "dsd"
            ? p.chooseDsdPcmRate(352800)
            : choice === "alac"
              ? p.chooseAssumeAlacLayout(true)
              : p.chooseRampMs(100);
        try {
          await p[retire]();
          expect(p.dsdPcmRate()).toBe(88200);
          expect(p.assumeAlacLayout()).toBe(false);
          expect(p.rampMs()).toBe(5);
          release();
          await pending;
          expect(p.dsdPcmRate()).toBe(88200);
          expect(p.assumeAlacLayout()).toBe(false);
          expect(p.rampMs()).toBe(5);
        } finally {
          release();
          await pending;
          dispose();
        }
      });
    }
  },
);
