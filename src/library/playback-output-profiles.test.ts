import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { idlePlayback } from "./playback-state";
import { defaultDspSettings } from "./audio-preferences";
import { activateInterfaceProfile } from "./account-preferences";
import {
  playbackControl,
  playbackOutputs,
  playbackProfile,
  playbackPresets,
  playbackState,
  playbackStart,
} from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  playbackControl: vi.fn(),
  playbackOutputs: vi.fn(),
  playbackProfile: vi.fn(),
  playbackPresets: vi.fn(),
  playbackState: vi.fn(),
  playbackStart: vi.fn(),
  requestAede: vi.fn(),
}));
let stored: Map<string, string>,
  dispose = () => {},
  active = { ...idlePlayback },
  profile = { ...defaultDspSettings };
const album = {
  reference: "release:one",
  title: "Release",
  artist: null,
  year: null,
  compilation: false,
  tags: [],
};
const tracks = [{ reference: "track:one", title: "Track", duration_ms: 5000, analyses: [] }];
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  stored = new Map();
  active = { ...idlePlayback };
  profile = { ...defaultDspSettings };
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k),
  });
  activateInterfaceProfile("playback-profiles", (v) => v);
  const profiles = new Map([["headphones", { ...defaultDspSettings, bass: 5 }]]);
  let revision = 0;
  vi.mocked(playbackPresets).mockImplementation(async (raw) => {
    const r = JSON.parse(raw);
    let id = r.id;
    if (r.action === "save") {
      id = "fallback";
      profiles.set(id, r.profile);
      revision++;
    }
    return JSON.stringify({
      version: 1,
      revision,
      presets: [...profiles.keys()].map((id) => ({ id, name: id, readonly: false })),
      id,
      ...(r.action === "profile" ? { profile: profiles.get(id) } : {}),
    });
  });
  vi.mocked(playbackProfile).mockImplementation(async (text) => text ?? JSON.stringify(profile));
  vi.mocked(playbackOutputs).mockResolvedValue(
    ["coreaudio:one", "coreaudio:two", "@hqplayer"].map((id) => ({ id, name: id, default: false })),
  );
  vi.mocked(playbackControl).mockImplementation(async (command, value) => {
    if (command === "dsp_profile") profile = JSON.parse(value as string);
    if (command === "pause") active = { ...active, status: "paused" };
    if (command === "resume") active = { ...active, status: "playing" };
    if (command === "output") active = { ...active, device: value as string };
    if (command === "stop") active = { ...idlePlayback };
    return active;
  });
  vi.mocked(playbackState).mockImplementation(async () => ({ ...active, dsp_settings: profile }));
  vi.mocked(playbackStart).mockImplementation(async () => {
    active = {
      ...idlePlayback,
      status: "playing",
      device: "coreaudio:one",
      reference: "track:one",
      total: 1,
      queue: [0],
    };
    return active;
  });
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function player() {
  return createRoot((cleanup) => {
    dispose = cleanup;
    return createPlayback(() => true, undefined, undefined, undefined, undefined, {
      native: () => true,
      allowed: () => true,
    });
  });
}
async function associated() {
  const p = player();
  await p.chooseOutput("coreaudio:one");
  await p.choosePolicy("dsp");
  expect(await p.outputProfiles.apply("headphones")).toBe(true);
  expect(await p.outputProfiles.remember(true)).toBe(true);
  return p;
}
it("restores the unbound output's original profile before resuming, and recalls the headphone profile on return", async () => {
  const p = await associated();
  await p.start(tracks, album, "Artist");
  vi.mocked(playbackControl).mockClear();
  await p.chooseOutput("coreaudio:two");
  expect(p.device()).toBe("coreaudio:two");
  expect(p.dsp().bass).toBe(0);
  expect(p.state().status).toBe("playing");
  const commands = vi.mocked(playbackControl).mock.calls.map((c) => c[0]);
  expect(commands.indexOf("pause")).toBeLessThan(commands.indexOf("output"));
  expect(commands.indexOf("dsp_profile")).toBeLessThan(commands.indexOf("resume"));
  await p.chooseOutput("coreaudio:one");
  expect(p.dsp().bass).toBe(5);
  expect(p.policy()).toBe("dsp");
});
it("keeps HQPlayer selectable after binding a local profile", async () => {
  const p = await associated();
  await p.chooseOutput("@hqplayer");
  expect(p.device()).toBe("@hqplayer");
  await p.chooseOutput("coreaudio:one");
  expect(p.device()).toBe("coreaudio:one");
});
it("refuses a disconnected associated output before touching playback", async () => {
  const p = await associated();
  vi.mocked(playbackOutputs).mockResolvedValue([]);
  vi.mocked(playbackControl).mockClear();
  await p.chooseOutput("coreaudio:one");
  expect(playbackControl).not.toHaveBeenCalled();
  expect(p.outputProfiles.error()).toMatch(/indisponible/);
});
it("does not apply or resume a profile after Stop retires its pending validation", async () => {
  const p = await associated();
  await p.start(tracks, album, "Artist");
  let finish!: (value: unknown) => void;
  vi.mocked(playbackOutputs).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = p.chooseOutput("coreaudio:two");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await p.action("stop");
  vi.mocked(playbackControl).mockClear();
  finish([]);
  await pending;
  expect(playbackControl).not.toHaveBeenCalled();
  expect(p.state().status).toBe("idle");
});
it("restores the selected output for this account without restoring or sending an endpoint volume", async () => {
  await associated();
  const remembered = [...stored].find(([key]) => key.startsWith("phemios.output-profiles"))!;
  expect(remembered[1]).not.toContain("volume");
  dispose();
  vi.mocked(playbackControl).mockClear();
  const restarted = player();
  expect(restarted.device()).toBe("coreaudio:one");
  expect(playbackControl).not.toHaveBeenCalled();
  activateInterfaceProfile("another-listener", (v) => v);
  restarted.reset();
  expect(restarted.outputProfiles.remembered()).toBe(false);
});
it.each(["dsp", "policy"])(
  "retains a newer %s choice made while output recall is validating",
  async (choice) => {
    const p = await associated();
    let finish!: (value: unknown) => void;
    vi.mocked(playbackOutputs).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = p.chooseOutput("coreaudio:two");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    if (choice === "dsp") await p.chooseDsp({ ...defaultDspSettings, bass: 7 });
    else await p.choosePolicy("without-effects");
    finish(["coreaudio:one", "coreaudio:two"].map((id) => ({ id, name: id, default: false })));
    await pending;
    expect(p.device()).toBe("coreaudio:one");
    if (choice === "dsp") expect(p.dsp().bass).toBe(7);
    else expect(p.policy()).toBe("without-effects");
  },
);
it.each(["stop", "dsp", "policy"])(
  "retires a pending native preset read after a newer %s action",
  async (choice) => {
    const p = await associated();
    await p.start(tracks, album, "Artist");
    const original = vi.mocked(playbackPresets).getMockImplementation()!;
    let finish!: () => void;
    vi.mocked(playbackPresets).mockImplementationOnce(async (raw) => {
      const reply = await original(raw);
      return new Promise((resolve) => {
        finish = () => resolve(reply);
      });
    });
    const pending = p.chooseOutput("coreaudio:two");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    if (choice === "stop") await p.action("stop");
    else if (choice === "dsp") await p.chooseDsp({ ...defaultDspSettings, bass: 7 });
    else await p.choosePolicy("without-effects");
    vi.mocked(playbackControl).mockClear();
    finish();
    await pending;
    expect(playbackControl).not.toHaveBeenCalled();
    expect(p.device()).toBe("coreaudio:one");
  },
);
