import { readPlaybackProfile, writePlaybackProfile } from "./playback-profile";
import { createPlaybackDspScope, playbackDspOutput } from "../components/playback-dsp-scope";
import { createMemo, createRoot } from "solid-js";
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
  playbackProfile,
} from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  playbackControl: vi.fn(),
  playbackImportImpulse: vi.fn(),
  playbackProfile: vi.fn(),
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
    removeItem: (key: string) => stored.delete(key),
  });
  vi.mocked(playbackProfile).mockImplementation(async (text) => text ?? JSON.stringify(settings));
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
      command === "dsp_profile"
        ? new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          })
        : Promise.resolve(idlePlayback),
    );
    const starting = p.start(tracks, album, "Artist");
    try {
      await vi.waitFor(() => expect(release).toBeTypeOf("function"));
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackControl).toHaveBeenCalledWith("dsp_profile", settings);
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
    await vi.waitFor(() => expect(playbackImportImpulse).toHaveBeenCalledOnce());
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
    expect(playbackControl).toHaveBeenCalledWith("dsp_profile", defaultDspSettings);
    expect(playbackControl).toHaveBeenCalledWith("crossfade", 0);
    expect(playbackControl).toHaveBeenCalledWith("repeat", "off");
    expect(interfacePreferences.getItem(audioPreferenceKey)).toBe(invalid);
    dispose();
  });
});

it.each(["reset", "revoke"] as const)(
  "restores acknowledged native choices when %s retires a pending setting",
  async (retire) => {
    for (const choice of ["dsd", "alac", "ramp", "album"] as const) {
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
              : choice === "album"
                ? p.chooseMeasureAlbumNormalization(true)
                : p.chooseRampMs(100);
        try {
          await p[retire]();
          expect(p.dsdPcmRate()).toBe(88200);
          expect(p.assumeAlacLayout()).toBe(false);
          expect(p.rampMs()).toBe(5);
          expect(p.measureAlbumNormalization()).toBe(false);
          release();
          await pending;
          expect(p.dsdPcmRate()).toBe(88200);
          expect(p.assumeAlacLayout()).toBe(false);
          expect(p.rampMs()).toBe(5);
          expect(p.measureAlbumNormalization()).toBe(false);
        } finally {
          release();
          await pending;
          dispose();
        }
      });
    }
  },
);

it("keeps the complete preset document through output reopening and later control edits", async () => {
  await createRoot(async (dispose) => {
    try {
      const p = player();
      await p.choosePolicy("dsp");
      const document = JSON.stringify({
        version: 1,
        processing: "shared",
        ...settings,
        impulse: {
          sample_rate: 48000,
          channels: 1,
          samples: Array.from({ length: 4096 }, (_, index) => (index === 0 ? 0.5 : 0.00001)),
        },
      });
      vi.mocked(playbackProfile).mockImplementation(async (text) => text ?? document);
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, dsp_settings: settings });
      expect(document.length).toBeGreaterThan(8192);
      await p.chooseProfile(document);
      expect(playbackControl).toHaveBeenCalledWith("dsp_profile", document);
      expect(p.dsp()).toEqual(settings);
      expect(readPlaybackProfile()).toBe(document);
      expect(
        JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).dspProfile,
      ).toBeUndefined();
      const edited = JSON.stringify({ ...JSON.parse(document), bass: 6 });
      vi.mocked(playbackProfile).mockResolvedValue(edited);
      await p.chooseDsp({ ...settings, bass: 6 });
      expect(readPlaybackProfile()).toBe(edited);
      vi.mocked(playbackControl).mockClear();
      await p.start(tracks, album, "Artist");
      expect(playbackControl).toHaveBeenCalledWith("dsp_profile", edited);
    } finally {
      dispose();
    }
  });
});
it("retires preset validation when a newer ordinary DSP edit is chosen", async () => {
  await createRoot(async (dispose) => {
    let resolve!: (value: string) => void;
    try {
      const p = player();
      await p.choosePolicy("dsp");
      vi.mocked(playbackProfile).mockImplementation(
        () =>
          new Promise<string>((done) => {
            resolve = done;
          }),
      );
      const result = p.chooseProfile("old preset").catch((error: unknown) => error);
      await p.chooseDsp({ ...settings, bass: 7 });
      vi.mocked(playbackControl).mockClear();
      resolve("old preset");
      expect(await result).toBeInstanceOf(Error);
      expect(playbackControl).not.toHaveBeenCalledWith("dsp_profile", "old preset");
      expect(p.dsp().bass).toBe(7);
    } finally {
      dispose();
    }
  });
});
it("initializes an owner with a complete profile so previous resources cannot survive", async () => {
  await createRoot(async (dispose) => {
    try {
      const events = new EventTarget();
      vi.stubGlobal("window", events);
      activateInterfaceProfile("preset-owner", (values) => values);
      const p = player();
      await p.choosePolicy("dsp");
      const document = JSON.stringify({
        version: 1,
        processing: "shared",
        ...settings,
        impulse: { sample_rate: 48000, channels: 1, samples: [0.5] },
      });
      vi.mocked(playbackProfile).mockImplementation(async (text) => text ?? document);
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, dsp_settings: settings });
      await p.chooseProfile(document);
      activateInterfaceProfile("fresh-owner", (values) => values);
      events.dispatchEvent(new Event("phemios-settings-loaded"));
      p.reset();
      vi.mocked(playbackControl).mockClear();
      await p.start(tracks, album, "Artist");
      expect(playbackControl).toHaveBeenCalledWith("dsp_profile", defaultDspSettings);
    } finally {
      dispose();
    }
  });
});

it("accepts shared native telemetry without losing an applied preset on the next tone edit", async () => {
  await createRoot(async (dispose) => {
    try {
      const p = player();
      await p.choosePolicy("dsp");
      const document = JSON.stringify({
        version: 1,
        processing: "shared",
        ...settings,
        equalizer_compensation: true,
      });
      vi.mocked(playbackProfile).mockResolvedValue(document);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        dsp_settings: {
          ...settings,
          version: 1,
          processing: "shared",
          equalizer_compensation: true,
        },
      });
      await p.chooseProfile(document);
      expect(p.error()).toBe("");
      expect(p.dsp()).toEqual(settings);
      expect(readPlaybackProfile()).toBe(document);
      const edited = JSON.stringify({ ...JSON.parse(document), bass: 6 });
      vi.mocked(playbackProfile).mockResolvedValue(edited);
      await p.chooseDsp({ ...settings, bass: 6 });
      expect(readPlaybackProfile()).toBe(edited);
    } finally {
      dispose();
    }
  });
});

it.each(["import", "clear"] as const)(
  "waits for acknowledged tone controls before an impulse %s",
  async (operation) => {
    await createRoot(async (dispose) => {
      const p = player();
      await p.choosePolicy("dsp");
      const events: string[] = [];
      let release!: () => void;
      vi.mocked(playbackControl).mockImplementation((action) => {
        if (action === "dsp_settings") {
          events.push("tone");
          return new Promise((resolve) => {
            release = () => {
              events.push("ack");
              resolve(idlePlayback);
            };
          });
        }
        if (action === "convolution_clear") events.push("clear");
        return Promise.resolve(idlePlayback);
      });
      vi.mocked(playbackImportImpulse).mockImplementation(async () => {
        events.push("import");
        return true;
      });
      const tone = p.chooseDsp(settings);
      const impulse = operation === "import" ? p.importImpulse() : p.clearImpulse();
      try {
        expect(events).toEqual(["tone"]);
        release();
        await Promise.all([tone, impulse]);
        expect(events).toEqual(["tone", "ack", operation]);
        expect(p.busy()).toBe(false);
        expect(p.error()).toBe("");
      } finally {
        release();
        await Promise.all([tone, impulse]);
        dispose();
      }
    });
  },
);

it("retires an older profile validation when an impulse change is chosen", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    let release!: (document: string) => void;
    vi.mocked(playbackProfile).mockImplementation((text) =>
      text === "older draft"
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Promise.resolve(JSON.stringify(defaultDspSettings)),
    );
    const profile = p.chooseProfile("older draft").catch((error: unknown) => error);
    try {
      await p.clearImpulse();
      release(JSON.stringify(settings));
      expect(await profile).toBeInstanceOf(Error);
      expect(playbackControl).not.toHaveBeenCalledWith("dsp_profile", JSON.stringify(settings));
    } finally {
      release(JSON.stringify(settings));
      await profile;
      dispose();
    }
  });
});

it("updates the saved DSP indicator reactively after importing only an impulse", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    const marked = createMemo(() => p.dspConfigured());
    const draftScope = createMemo(createPlaybackDspScope(p));
    const capturedScope = draftScope();
    expect(marked()).toBe(false);
    const document = JSON.stringify({
      ...defaultDspSettings,
      impulse: { sample_rate: 48000, channels: 1, samples: [0.5] },
    });
    vi.mocked(playbackImportImpulse).mockResolvedValue(true);
    vi.mocked(playbackProfile).mockResolvedValue(document);
    try {
      await p.importImpulse();
      expect(readPlaybackProfile()).toBe(document);
      expect(marked()).toBe(true);
      expect(draftScope()).not.toBe(capturedScope);
    } finally {
      dispose();
    }
  });
});

it("reads the current account's retained profile before its first playback", async () => {
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first-dsp-owner", (values) => values);
    const p = player();
    activateInterfaceProfile("next-dsp-owner", (values) => values);
    p.reset();
    const old = JSON.stringify({ ...settings, impulse: { samples: [0.5] } });
    vi.mocked(playbackProfile).mockImplementation(async (text) => text ?? old);
    try {
      const profile = JSON.parse(await p.readProfile());
      expect(profile).toEqual(defaultDspSettings);
      expect(playbackProfile).toHaveBeenCalledWith(JSON.stringify(defaultDspSettings));
    } finally {
      dispose();
    }
  });
});

it.each(["import", "clear"] as const)(
  "does not run a queued impulse %s after its owner retires",
  async (operation) => {
    await createRoot(async (dispose) => {
      activateInterfaceProfile("old-resource-owner", (values) => values);
      const p = player();
      await p.choosePolicy("dsp");
      let release!: () => void;
      vi.mocked(playbackControl).mockImplementation((action) =>
        action === "dsp_settings"
          ? new Promise((resolve) => {
              release = () => resolve(idlePlayback);
            })
          : Promise.resolve(idlePlayback),
      );
      const tone = p.chooseDsp(settings);
      const resource = operation === "import" ? p.importImpulse() : p.clearImpulse();
      try {
        activateInterfaceProfile("next-resource-owner", (values) => values);
        p.reset();
        release();
        await Promise.all([tone, resource]);
        expect(playbackImportImpulse).not.toHaveBeenCalled();
        expect(playbackControl).not.toHaveBeenCalledWith("convolution_clear", null);
        expect(p.busy()).toBe(false);
        expect(readPlaybackProfile()).toBeNull();
      } finally {
        release();
        await Promise.all([tone, resource]);
        dispose();
      }
    });
  },
);

it("applies an EQ edit against current intent without importing older tone values or polling another snapshot", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    await p.chooseDsp(settings);
    const revision = p.equalizerRevision();
    const baseline = JSON.stringify({ ...settings, treble: 11 });
    const draft = JSON.stringify({ ...JSON.parse(baseline), equalizer: { enabled: true } });
    const canonical = { version: 1, processing: "shared", ...settings };
    vi.mocked(playbackProfile).mockResolvedValue(
      JSON.stringify({ version: 1, profile: canonical, settings }),
    );
    vi.mocked(playbackState).mockClear();
    try {
      await p.chooseProfileEdit(draft, baseline, 96000);
      expect(playbackProfile).toHaveBeenCalledWith(
        JSON.stringify(settings),
        null,
        null,
        JSON.stringify({
          action: "apply_edit",
          sample_rate: 96000,
          base: JSON.parse(baseline),
          draft: JSON.parse(draft),
        }),
      );
      expect(playbackControl).toHaveBeenCalledWith("dsp_profile", JSON.stringify(canonical));
      expect(p.dsp().treble).toBe(-2);
      expect(p.equalizerRevision()).toBe(revision);
      expect(playbackState).not.toHaveBeenCalled();
      expect(JSON.parse(readPlaybackProfile()!).treble).toBe(-2);
    } finally {
      dispose();
    }
  });
});

it("an external tone edit retires a live EQ editor even when its acknowledged tone is unchanged", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    const revision = p.equalizerRevision();
    try {
      await p.chooseDsp({ ...p.dsp() });
      expect(p.equalizerRevision()).toBeGreaterThan(revision);
    } finally {
      dispose();
    }
  });
});

it("reloads the global EQ after an external preset acknowledgement, including unchanged quick controls", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    const scope = createPlaybackDspScope({ dsp: () => null, profileRevision: p.equalizerRevision });
    const document = JSON.stringify({ version: 1, processing: "shared", ...settings });
    vi.mocked(playbackProfile).mockResolvedValue(document);
    vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, dsp_settings: settings });
    try {
      const applying = p.chooseProfile(document);
      const validating = scope();
      await applying;
      expect(scope()).not.toBe(validating);
    } finally {
      dispose();
    }
  });
});

it("reconciles retained profile resources with current synchronized tone before opening the EQ", async () => {
  await createRoot(async (dispose) => {
    const old = JSON.stringify({ version: 1, processing: "shared", ...settings, treble: 11 });
    const canonical = JSON.stringify({ version: 1, processing: "shared", ...settings });
    interfacePreferences.setItem(
      audioPreferenceKey,
      JSON.stringify({ ...defaultAudioPreferences, dsp: settings }),
    );
    writePlaybackProfile(old);
    const p = player();
    vi.mocked(playbackProfile).mockResolvedValue(canonical);
    try {
      expect(p.dsp().treble).toBe(-2);
      expect(await p.readProfile()).toBe(canonical);
      expect(playbackProfile).toHaveBeenCalledWith(JSON.stringify(settings), old);
      expect(readPlaybackProfile()).toBe(canonical);
      expect(playbackControl).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it.each(["EQ", "preset"] as const)(
  "does not acknowledge %s while a previous tone write is still pending",
  async (kind) => {
    await createRoot(async (dispose) => {
      const p = player();
      await p.choosePolicy("dsp");
      let release!: () => void;
      vi.mocked(playbackControl).mockImplementation((action) =>
        action === "dsp_settings"
          ? new Promise((resolve) => {
              release = () => resolve(idlePlayback);
            })
          : Promise.resolve(idlePlayback),
      );
      vi.mocked(playbackProfile).mockResolvedValue(
        JSON.stringify({
          version: 1,
          profile: { version: 1, processing: "shared", ...settings },
          settings,
        }),
      );
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, dsp_settings: settings });
      const tone = p.chooseDsp(settings);
      let acknowledged = false;
      const edit = (
        kind === "EQ"
          ? p.chooseProfileEdit(JSON.stringify(settings), JSON.stringify(settings))
          : p.chooseProfile(JSON.stringify(settings))
      ).then(() => {
        acknowledged = true;
      });
      try {
        // Let immediately resolved native/profile mocks finish; the held tone write must still own completion.
        await vi.advanceTimersByTimeAsync(0);
        expect(acknowledged).toBe(false);
        release();
        await Promise.all([tone, edit]);
        expect(acknowledged).toBe(true);
      } finally {
        release();
        await Promise.allSettled([tone, edit]);
        dispose();
      }
    });
  },
);

it("retires a pending profile read when synchronized preferences reload for the same owner", async () => {
  await createRoot(async (dispose) => {
    const events = new EventTarget();
    vi.stubGlobal("window", events);
    const p = player();
    let release!: (text: string) => void;
    vi.mocked(playbackProfile).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const reading = p.readProfile().catch((error: unknown) => error);
    await Promise.resolve();
    interfacePreferences.setItem(
      audioPreferenceKey,
      JSON.stringify({ ...defaultAudioPreferences, dsp: { ...settings, treble: 5 } }),
    );
    events.dispatchEvent(new Event("phemios-settings-loaded"));
    release(JSON.stringify(settings));
    try {
      expect(await reading).toBeInstanceOf(Error);
      expect(p.dsp().treble).toBe(5);
    } finally {
      dispose();
    }
  });
});

it("does not overwrite reloaded audio preferences with a late DSP acknowledgement", async () => {
  await createRoot(async (dispose) => {
    const events = new EventTarget();
    vi.stubGlobal("window", events);
    const p = player();
    await p.choosePolicy("dsp");
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementation((action) =>
      action === "dsp_settings"
        ? new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          })
        : Promise.resolve(idlePlayback),
    );
    const writing = p.chooseDsp(settings);
    const reloaded = { ...settings, treble: 5 };
    interfacePreferences.setItem(
      audioPreferenceKey,
      JSON.stringify({ ...defaultAudioPreferences, dsp: reloaded }),
    );
    events.dispatchEvent(new Event("phemios-settings-loaded"));
    release();
    try {
      await writing;
      expect(p.dsp().treble).toBe(5);
      expect(JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).dsp.treble).toBe(5);
    } finally {
      dispose();
    }
  });
});

it("retires preset validation when synchronized preferences reload for the same owner", async () => {
  await createRoot(async (dispose) => {
    const events = new EventTarget();
    vi.stubGlobal("window", events);
    const p = player();
    await p.choosePolicy("dsp");
    let release!: (text: string) => void;
    vi.mocked(playbackProfile).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = p.chooseProfile(JSON.stringify(settings)).catch((error: unknown) => error);
    interfacePreferences.setItem(
      audioPreferenceKey,
      JSON.stringify({ ...defaultAudioPreferences, dsp: { ...settings, treble: 5 } }),
    );
    events.dispatchEvent(new Event("phemios-settings-loaded"));
    vi.mocked(playbackControl).mockClear();
    release(JSON.stringify(settings));
    try {
      expect(await pending).toBeInstanceOf(Error);
      expect(playbackControl).not.toHaveBeenCalledWith("dsp_profile", JSON.stringify(settings));
      expect(p.dsp().treble).toBe(5);
    } finally {
      dispose();
    }
  });
});

it.each(["import", "clear"] as const)(
  "does not retain a late impulse %s over reloaded preferences",
  async (action) => {
    await createRoot(async (dispose) => {
      const events = new EventTarget();
      vi.stubGlobal("window", events);
      const p = player();
      await p.choosePolicy("dsp");
      let release!: () => void;
      if (action === "import")
        vi.mocked(playbackImportImpulse).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              release = () => resolve(true);
            }),
        );
      else
        vi.mocked(playbackControl).mockImplementation((command) =>
          command === "convolution_clear"
            ? new Promise((resolve) => {
                release = () => resolve(idlePlayback);
              })
            : Promise.resolve(idlePlayback),
        );
      const pending = action === "import" ? p.importImpulse() : p.clearImpulse();
      await vi.waitFor(() => expect(release).toBeTypeOf("function"));
      interfacePreferences.setItem(
        audioPreferenceKey,
        JSON.stringify({ ...defaultAudioPreferences, dsp: { ...settings, treble: 5 } }),
      );
      events.dispatchEvent(new Event("phemios-settings-loaded"));
      vi.mocked(playbackProfile).mockClear();
      release();
      try {
        await pending;
        expect(playbackProfile).not.toHaveBeenCalled();
        expect(readPlaybackProfile()).toBeNull();
        expect(p.dsp().treble).toBe(5);
      } finally {
        dispose();
      }
    });
  },
);

it.each(["EQ", "preset"] as const)(
  "clears a prior refused DSP write when %s application succeeds",
  async (kind) => {
    await createRoot(async (dispose) => {
      const p = player();
      await p.choosePolicy("dsp");
      vi.mocked(playbackControl).mockRejectedValueOnce(Error("Temporarily busy"));
      await p.chooseDsp(settings);
      expect(p.error()).not.toBe("");
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, dsp_settings: settings });
      vi.mocked(playbackProfile).mockImplementation(async (text, _base, _path, operation) =>
        operation
          ? JSON.stringify({
              version: 1,
              profile: { version: 1, processing: "shared", ...settings },
              settings,
            })
          : (text ?? JSON.stringify(settings)),
      );
      try {
        if (kind === "EQ")
          await p.chooseProfileEdit(JSON.stringify(settings), JSON.stringify(settings));
        else await p.chooseProfile(JSON.stringify(settings));
        expect(p.error()).toBe("");
        expect(p.dsp()).toEqual(settings);
      } finally {
        dispose();
      }
    });
  },
);

it("defaults to reuse-only album normalization and persists explicit measurement before Play", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    expect(p.measureAlbumNormalization()).toBe(false);
    await p.chooseMeasureAlbumNormalization(true);
    expect(p.measureAlbumNormalization()).toBe(true);
    expect(
      JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).measureAlbumNormalization,
    ).toBe(true);
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("measure_album_normalization", true);
    expect(playbackStart).toHaveBeenCalled();
    dispose();
  });
});
it("preserves the previous album preparation preference after a rejected update", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.chooseMeasureAlbumNormalization(true);
    vi.mocked(playbackControl).mockRejectedValueOnce(Error("unavailable"));
    await p.chooseMeasureAlbumNormalization(false);
    expect(p.measureAlbumNormalization()).toBe(true);
    expect(
      JSON.parse(interfacePreferences.getItem(audioPreferenceKey)!).measureAlbumNormalization,
    ).toBe(true);
    dispose();
  });
});

it.each(["applied", "refused", "coalesced"] as const)(
  "keeps an acknowledged EQ after a queued quick control is %s",
  async (outcome) => {
    await createRoot(async (dispose) => {
      const p = player();
      await p.choosePolicy("dsp");
      const equalizer = {
        enabled: true,
        band_count: 1,
        bands: [{ enabled: true, kind: "bell" as const, frequency_hz: 1000, gain_db: 1, q: 1 }],
      };
      const initial = { ...settings, equalizer };
      await p.chooseDsp(initial);
      const edited = { ...equalizer, bands: [{ ...equalizer.bands[0]!, gain_db: 6 }] };
      vi.mocked(playbackProfile).mockImplementation(async (text, base, _path, operation) => {
        if (operation) {
          const request = JSON.parse(operation);
          const controls = {
            ...initial,
            equalizer: edited,
            bass: request.draft.bass,
            treble: request.draft.treble,
          };
          return JSON.stringify({ version: 1, profile: controls, settings: controls });
        }
        return base ? JSON.stringify({ ...JSON.parse(base), ...JSON.parse(text!) }) : text!;
      });
      let release!: () => void;
      vi.mocked(playbackControl).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(idlePlayback);
          }),
      );
      if (outcome === "refused")
        vi.mocked(playbackControl).mockRejectedValueOnce(Error("Quick control refused"));
      const eq = p.chooseProfileEdit(
        JSON.stringify({ ...initial, equalizer: edited }),
        JSON.stringify(initial),
      );
      try {
        await vi.waitFor(() => expect(release).toBeTypeOf("function"));
        await p.chooseDsp({ ...p.dsp(), bass: 6 });
        if (outcome === "coalesced") await p.chooseDsp({ ...p.dsp(), treble: 5 });
        release();
        await eq;
        expect(p.dsp().bass).toBe(outcome === "refused" ? initial.bass : 6);
        expect(p.dsp().treble).toBe(outcome === "coalesced" ? 5 : initial.treble);
        expect(p.error()).toBe(outcome === "refused" ? "Quick control refused" : "");
        expect(p.dsp().equalizer).toEqual(edited);
        expect(JSON.parse(readPlaybackProfile()!).equalizer).toEqual(edited);
      } finally {
        release?.();
        await eq;
        dispose();
      }
    });
  },
);

it("resets the complete global DSP document and crossfade without writing album annotations", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dsp");
    await p.chooseCrossfade(500);
    await p.chooseDsp(settings);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      dsp_settings: defaultDspSettings,
    });
    await p.resetDsp();
    expect(playbackProfile).toHaveBeenCalledWith(JSON.stringify(defaultDspSettings));
    expect(p.dsp()).toEqual(defaultDspSettings);
    expect(p.crossfade()).toBe(0);
    dispose();
  });
});

it("applies local DSP only to a compatible output, including a system AirPlay device", () => {
  const library = {
    player: {
      policy: () => "dsp",
      device: () => "System AirPlay",
      nativeState: () => ({ status: "idle" }),
      isCd: () => false,
    },
    networkAudio: { active: () => false },
    radio: { status: () => "idle" },
    podcast: { status: () => "idle" },
  };
  expect(playbackDspOutput(library, true)).toBe("local");
  expect(playbackDspOutput(library, false)).toBe("web");
  library.networkAudio.active = () => true;
  expect(playbackDspOutput(library, true)).toBe("network");
  library.player.nativeState = () => ({ status: "playing" });
  expect(playbackDspOutput(library, true)).toBe("local");
  library.player.nativeState = () => ({ status: "idle" });
  library.networkAudio.active = () => false;
  library.radio.status = () => "playing";
  expect(playbackDspOutput(library, true)).toBe("stream");
  library.radio.status = () => "idle";
  library.podcast.status = () => "connecting";
  expect(playbackDspOutput(library, true)).toBe("stream");
  library.podcast.status = () => "idle";
  expect(playbackDspOutput(library, true)).toBe("local");
  for (const policy of ["dop", "bit-perfect", "without-effects"]) {
    library.player.policy = () => policy;
    expect(playbackDspOutput(library, true)).toBe("off");
  }
  library.player.device = () => "@hqplayer";
  expect(playbackDspOutput(library, true)).toBe("hqplayer");
  library.player.isCd = () => true;
  library.player.device = () => "";
  library.player.policy = () => "dsp";
  expect(playbackDspOutput(library, true)).toBe("local");
  library.player.policy = () => "without-effects";
  expect(playbackDspOutput(library, true)).toBe("off");
});

it("uses the actual active DSP route during an output switch and the selected route at rest", () => {
  let status = "playing",
    actualDevice = "@hqplayer",
    actualPolicy = "hqplayer";
  const library = {
    player: {
      policy: () => "dsp",
      device: () => "coreaudio:next",
      isCd: () => false,
      nativeState: () => ({ status, device: actualDevice, policy: actualPolicy }),
    },
    networkAudio: { active: () => false },
    radio: { status: () => "idle" },
    podcast: { status: () => "idle" },
  };
  expect(playbackDspOutput(library, true)).toBe("hqplayer");
  actualDevice = "coreaudio:current";
  actualPolicy = "bit-perfect";
  expect(playbackDspOutput(library, true)).toBe("off");
  status = "idle";
  expect(playbackDspOutput(library, true)).toBe("local");
});
