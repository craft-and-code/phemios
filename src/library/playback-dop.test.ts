import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { idlePlayback, parseOutputs, parsePlayback } from "./playback-state";
import { audioPreferenceKey } from "./audio-preferences";
import {
  getRuntimeInfo,
  playbackAppend,
  playbackState,
  playbackStart,
  playbackControl,
  playbackOutputs,
  requestAede,
  startCd,
} from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  getRuntimeInfo: vi.fn(),
  playbackAppend: vi.fn(),
  playbackState: vi.fn(),
  playbackStart: vi.fn(),
  playbackControl: vi.fn(),
  playbackOutputs: vi.fn(),
  requestAede: vi.fn(),
  startCd: vi.fn(),
}));
const runtime = {
  bridgeVersion: 1,
  name: "Phémios",
  version: "test",
  native: true,
  capabilities: ["native_dsd_dop"],
};
const album = {
  reference: "release:one",
  title: "DSD",
  artist: null,
  year: null,
  compilation: false,
  tags: [],
};
const tracks = [{ reference: "track:one", title: "DSD", duration_ms: 5000, analyses: [] }];
const native = { native: () => true, allowed: () => true };
let stored: Map<string, string>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  vi.mocked(getRuntimeInfo).mockResolvedValue(runtime);
  vi.mocked(playbackState).mockResolvedValue(idlePlayback);
  vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dsd_original_playback"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function player(nativeAccess = true) {
  return createPlayback(
    () => true,
    undefined,
    undefined,
    undefined,
    undefined,
    nativeAccess ? native : undefined,
  );
}
async function select(p: ReturnType<typeof player>) {
  await p.choosePolicy("dop");
  await p.chooseOutput("@dop/coreaudio:fixture");
}
it("requires a native capability and an explicit DAC, without persisting DoP into account preferences", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await p.choosePolicy("dop");
    expect(p.policy()).toBe("dop");
    expect(p.canStart("track:one")).toBe(false);
    await p.chooseOutput("pcm-output");
    expect(p.device()).toBe("");
    await p.chooseOutput("@dop/coreaudio:fixture");
    expect(p.canStart("track:one")).toBe(true);
    expect(stored.get(audioPreferenceKey) ?? "").not.toContain('"dop"');
    expect(p.canStart("track:cd/0123456789abcdef/1")).toBe(false);
    dispose();
  });
});
it.each([
  { ...runtime, native: false },
  { ...runtime, capabilities: [] },
])("refuses a browser/old desktop before preparing an original-bit stream", async (info) => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue(info);
    const p = player(info.native);
    await p.choosePolicy("dop");
    expect(p.policy()).toBe("without-effects");
    expect(p.error()).toMatch(/Phémios/);
    expect(playbackStart).not.toHaveBeenCalled();
    expect(requestAede).not.toHaveBeenCalled();
    dispose();
  });
});
it("checks the exact source capability, skips PCM gain/crossfade and starts the explicit DoP route", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await select(p);
    vi.mocked(playbackControl).mockClear();
    await p.start(tracks, album, "Artist");
    expect(requestAede).toHaveBeenCalledWith(
      "/api/v1/status",
      {},
      "GET",
      null,
      "server",
      undefined,
    );
    expect(playbackStart).toHaveBeenCalledWith(["track:one"], "@dop/coreaudio:fixture", 0, "dop");
    expect(vi.mocked(playbackControl).mock.calls).toEqual([
      ["repeat", "off"],
      ["mute", false],
    ]);
    await p.volume(0.25);
    expect(playbackControl).not.toHaveBeenCalledWith("volume", 0.25);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      transport: "dop",
      dop_muted: true,
    });
    await p.toggleMute();
    expect(playbackControl).toHaveBeenLastCalledWith("mute", true);
    expect(p.state().dop_muted).toBe(true);
    expect(playbackAppend).not.toHaveBeenCalled();
    expect(startCd).not.toHaveBeenCalled();
    dispose();
  });
});
it.each([{}, { capabilities: [] }, { capabilities: "dsd_original_playback" }])(
  "refuses an old/unknown engine without a PCM fallback",
  async (info) => {
    await createRoot(async (dispose) => {
      const p = player();
      await select(p);
      vi.mocked(requestAede).mockResolvedValue(info);
      await p.start(tracks, album, "Artist");
      expect(playbackStart).not.toHaveBeenCalled();
      expect(p.error()).toMatch(/Aède/);
      dispose();
    });
  },
);
it("owns a pending capability request and retires it on source logout", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await select(p);
    let resolve!: (value: unknown) => void;
    vi.mocked(requestAede).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = p.start(tracks, album, "Artist");
    await vi.waitFor(() => expect(requestAede).toHaveBeenCalledOnce());
    expect(p.ownsSource("server")).toBe(true);
    await p.revoke();
    resolve({ capabilities: ["dsd_original_playback"] });
    await pending;
    expect(p.ownsSource("server")).toBe(false);
    expect(playbackStart).not.toHaveBeenCalled();
    expect(p.state().status).toBe("idle");
    expect(p.busy()).toBe(false);
    dispose();
  });
});
it("discovers only the selected transport and returns safely to software PCM controls", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    await select(p);
    vi.mocked(playbackOutputs).mockResolvedValue([
      { id: "@dop/coreaudio:fixture", name: "DAC", default: false, dop: true },
    ]);
    const pending = p.discover();
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(playbackOutputs).toHaveBeenCalledWith("dop");
    expect(p.outputs()[0]?.dop).toBe(true);
    await p.choosePolicy("without-effects");
    expect(p.device()).toBe("");
    expect(p.outputs()).toEqual([]);
    await p.volume(0.25);
    expect(playbackControl).toHaveBeenLastCalledWith("volume", 0.25);
    await p.start(tracks, album, "Artist");
    expect(playbackStart).toHaveBeenLastCalledWith(["track:one"], "", 0, "without-effects");
    dispose();
  });
});
it("retains legacy PCM selector bounds and admits the complete UTF-8 native DoP envelope", () => {
  const output = (id: string, dop?: boolean) => [
    { id, name: "DAC", default: false, ...(dop === undefined ? {} : { dop }) },
  ];
  expect(parseOutputs(output("x".repeat(2048)))).toHaveLength(1);
  expect(parseOutputs(output("é".repeat(2048)))).toHaveLength(1);
  expect(() => parseOutputs(output("x".repeat(2049)))).toThrow();
  expect(parseOutputs(output("@dop/coreaudio:" + "é".repeat(2048), true))).toHaveLength(1);
  expect(() => parseOutputs(output("@dop/coreaudio:" + "é".repeat(2049), true))).toThrow();
  expect(() => parseOutputs(output("@dop/coreaudio:fixture"))).toThrow();
  expect(() => parseOutputs(output("pcm", true))).toThrow();
  for (const source_rate of [2822400, 5644800, 11289600, 22579200])
    expect(
      parsePlayback({ ...idlePlayback, transport: "dop", source_rate, dop_muted: true })
        .source_rate,
    ).toBe(source_rate);
  for (const change of [
    { transport: "dsd" },
    { source_rate: 176400 },
    { source_rate: 45158400 },
    { dop_muted: 0 },
  ])
    expect(() => parsePlayback({ ...idlePlayback, ...change })).toThrow();
});
