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
  // Tests choosing an original transport use an inventory with its exact selectable fixture.
  vi.mocked(playbackOutputs).mockImplementation(async (policy) =>
    policy === "dop"
      ? [{ id: "@dop/coreaudio:fixture", name: "USB DAC", default: false, dop: true }]
      : policy === "bit-perfect"
        ? [{ id: "@integer/coreaudio:fixture", name: "USB DAC", default: false, integer: true }]
        : [],
  );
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
    vi.mocked(playbackOutputs).mockResolvedValue([]);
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

it("requires an explicit integer output and rejects outputs from another transport in either direction", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_dsd_dop", "native_integer_pcm"],
    });
    const p = player();
    try {
      await p.choosePolicy("bit-perfect");
      expect(p.policy()).toBe("bit-perfect");
      expect(p.canStart("track:one")).toBe(false);
      await p.chooseOutput("ordinary-output");
      expect(p.device()).toBe("");
      await p.chooseOutput("@dop/coreaudio:fixture");
      expect(p.device()).toBe("");
      await p.chooseOutput("@integer/coreaudio:fixture");
      expect(p.device()).toBe("@integer/coreaudio:fixture");
      expect(p.canStart("track:one")).toBe(true);
      await p.choosePolicy("without-effects");
      await p.chooseOutput("@integer/coreaudio:fixture");
      expect(p.device()).toBe("");
    } finally {
      dispose();
    }
  });
});
it("preserves integer-output identity and its complete UTF-8 envelope without mixing transport flags", () => {
  const output = {
    id: "@integer/coreaudio:" + "é".repeat(2043),
    name: "DAC",
    default: false,
    integer: true,
  };
  expect(parseOutputs([output])[0]).toEqual(output);
  for (const change of [
    { integer: undefined },
    { integer: "true" },
    { dop: true },
    { id: "ordinary-output" },
    { id: "@integer/coreaudio:" + "é".repeat(2044) },
  ])
    expect(() => parseOutputs([{ ...output, ...change }])).toThrow();
});
it("checks integer support on the source before starting and leaves DSP preferences and software gain untouched", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_integer_pcm"],
    });
    const p = player();
    try {
      await p.choosePolicy("bit-perfect");
      await p.chooseOutput("@integer/coreaudio:fixture");
      const before = { ...p.dsp() };
      const preference = stored.get(audioPreferenceKey);
      vi.mocked(playbackControl).mockClear();
      await p.chooseDsp({ ...before, normalize: "track" });
      await p.chooseRampMs(10);
      await p.chooseDsdPcmRate(176400);
      await p.chooseAssumeAlacLayout(true);
      await p.volume(0.2);
      expect(p.dsp()).toEqual(before);
      expect(stored.get(audioPreferenceKey)).toBe(preference);
      expect(playbackControl).not.toHaveBeenCalled();
      vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
      await p.start(tracks, album, "Artist");
      expect(playbackStart).not.toHaveBeenCalled();
      expect(p.error()).toMatch(/Aède/);
      vi.mocked(requestAede).mockResolvedValue({ capabilities: ["integer_pcm_transport_v1"] });
      await p.start(tracks, album, "Artist");
      expect(playbackStart).toHaveBeenLastCalledWith(
        ["track:one"],
        "@integer/coreaudio:fixture",
        0,
        "bit-perfect",
      );
      expect(playbackControl).toHaveBeenCalledWith("repeat", "off");
      expect(playbackControl).not.toHaveBeenCalledWith("volume", expect.anything());
    } finally {
      dispose();
    }
  });
});

it.each(
  (["dop", "bit-perfect"] as const).flatMap((policy) =>
    (["ended", "error"] as const).map((status) => ({ policy, status })),
  ),
)("retires $policy after $status before returning to software DSP", async ({ policy, status }) => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_dsd_dop", "native_integer_pcm"],
    });
    vi.mocked(requestAede).mockResolvedValue({
      capabilities: ["dsd_original_playback", "integer_pcm_transport_v1"],
    });
    const p = player(),
      device = policy === "dop" ? "@dop/coreaudio:fixture" : "@integer/coreaudio:fixture";
    try {
      await p.choosePolicy(policy);
      await p.chooseOutput(device);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status,
        reference: "track:one",
        total: 1,
        device,
      });
      await p.start(tracks, album, "Artist");
      expect(p.state().status).toBe(status);
      vi.mocked(playbackControl).mockClear();
      vi.mocked(playbackState).mockResolvedValue(idlePlayback);
      await p.chooseMode("dsp");
      expect(playbackControl).toHaveBeenCalledWith("stop", null);
      expect(p.policy()).toBe("dsp");
      expect(p.device()).toBe("");
    } finally {
      dispose();
    }
  });
});
it("keeps the original transport and device when retiring an ended integer route fails", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_integer_pcm"],
    });
    vi.mocked(requestAede).mockResolvedValue({ capabilities: ["integer_pcm_transport_v1"] });
    const p = player(),
      device = "@integer/coreaudio:fixture";
    try {
      await p.choosePolicy("bit-perfect");
      await p.chooseOutput(device);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "ended",
        reference: "track:one",
        total: 1,
        device,
      });
      await p.start(tracks, album, "Artist");
      vi.mocked(playbackControl).mockRejectedValueOnce(new Error("Device retirement failed"));
      await p.chooseMode("dsp");
      expect(p.policy()).toBe("bit-perfect");
      expect(p.device()).toBe(device);
      expect(p.error()).toBe("Device retirement failed");
    } finally {
      dispose();
    }
  });
});

it("retains the explicitly chosen physical device across native transport modes using discovered identities", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_dsd_dop", "native_integer_pcm"],
    });
    vi.mocked(playbackOutputs).mockImplementation(async (mode) => [
      mode === "dop"
        ? { id: "@dop/coreaudio:fixture", name: "USB DAC", default: false, dop: true }
        : mode === "bit-perfect"
          ? { id: "@integer/coreaudio:fixture", name: "USB DAC", default: false, integer: true }
          : { id: "coreaudio:fixture", name: "USB DAC", default: false },
    ]);
    const p = player();
    try {
      await p.chooseOutput("coreaudio:fixture");
      await p.chooseMode("dop");
      expect(p.policy()).toBe("dop");
      expect(p.device()).toBe("@dop/coreaudio:fixture");
      await p.chooseMode("dsp");
      expect(p.policy()).toBe("dsp");
      expect(p.device()).toBe("coreaudio:fixture");
      await p.chooseMode("bit-perfect");
      expect(p.policy()).toBe("bit-perfect");
      expect(p.device()).toBe("@integer/coreaudio:fixture");
      expect(p.canStart("track:one")).toBe(true);
      expect(p.outputs().map((output) => output.id)).toEqual(["@integer/coreaudio:fixture"]);
    } finally {
      dispose();
    }
  });
});

it("does not select a same-named device or a default when the explicit physical device is absent", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      ...runtime,
      capabilities: ["native_integer_pcm"],
    });
    vi.mocked(playbackOutputs).mockResolvedValue([
      { id: "@integer/coreaudio:other", name: "USB DAC", default: false, integer: true },
    ]);
    const p = player();
    try {
      await p.chooseOutput("coreaudio:fixture");
      await p.chooseMode("bit-perfect");
      expect(p.policy()).toBe("bit-perfect");
      expect(p.device()).toBe("");
      expect(p.canStart("track:one")).toBe(false);
    } finally {
      dispose();
    }
  });
});

it("keeps the admitted original route until Stop and its state refresh complete", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    try {
      await select(p);
      let stop!: () => void;
      vi.mocked(playbackControl).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            stop = () => resolve(idlePlayback);
          }),
      );
      let snapshot!: () => void;
      vi.mocked(playbackState).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            snapshot = () => resolve(idlePlayback);
          }),
      );
      vi.mocked(playbackOutputs).mockResolvedValue([
        { id: "coreaudio:fixture", name: "USB DAC", default: false },
      ]);
      const switching = p.chooseMode("dsp");
      for (let step = 0; step < 8; step++) await Promise.resolve();
      expect(p.busy()).toBe(true);
      expect(p.policy()).toBe("dop");
      expect(p.device()).toBe("@dop/coreaudio:fixture");
      stop();
      for (let step = 0; step < 8; step++) await Promise.resolve();
      expect(p.policy()).toBe("dop");
      expect(p.device()).toBe("@dop/coreaudio:fixture");
      await p.chooseOutput("coreaudio:other");
      snapshot();
      await switching;
      expect(p.policy()).toBe("dsp");
      expect(p.device()).toBe("coreaudio:fixture");
      expect(p.busy()).toBe(false);
      expect(playbackStart).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("retains the previous route when destination device discovery fails", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    try {
      await select(p);
      vi.mocked(playbackOutputs).mockRejectedValueOnce(new Error("Device discovery failed"));
      await p.chooseMode("dsp");
      expect(p.policy()).toBe("dop");
      expect(p.device()).toBe("@dop/coreaudio:fixture");
      expect(p.error()).toBe("Device discovery failed");
      expect(p.busy()).toBe(false);
    } finally {
      dispose();
    }
  });
});

it("blocks a missing exact DAC after refresh and restores it when that same identity returns", async () => {
  await createRoot(async (dispose) => {
    const p = player(),
      device = "@dop/coreaudio:fixture";
    const original = { id: device, name: "USB DAC", dop: true, default: false };
    vi.mocked(playbackOutputs)
      .mockResolvedValueOnce([original])
      .mockResolvedValueOnce([{ ...original, id: "@dop/coreaudio:other" }])
      .mockResolvedValueOnce([original]);
    try {
      await select(p);
      expect(p.canStart("track:one")).toBe(true);
      const missing = p.discover();
      await vi.advanceTimersByTimeAsync(1000);
      await missing;
      expect(p.device()).toBe(device);
      expect(p.canStart("track:one")).toBe(false);
      await p.start(tracks, album, "Artist");
      expect(playbackStart).not.toHaveBeenCalled();

      const reconnected = p.discover();
      await vi.advanceTimersByTimeAsync(1000);
      await reconnected;
      expect(p.device()).toBe(device);
      expect(p.canStart("track:one")).toBe(true);
      await p.start(tracks, album, "Artist");
      expect(playbackStart).toHaveBeenCalledWith(["track:one"], device, 0, "dop");
    } finally {
      dispose();
    }
  });
});

it("does not keep HQPlayer selected when it disappears during the switch from DoP", async () => {
  await createRoot(async (dispose) => {
    const p = player(),
      hq = { id: "@hqplayer", name: "HQPlayer", default: false };
    vi.mocked(playbackOutputs).mockResolvedValueOnce([hq]).mockResolvedValueOnce([]);
    try {
      await p.choosePolicy("dop");
      await p.chooseMode("hqplayer");
      expect(p.policy()).toBe("without-effects");
      expect(p.device()).toBe("");
      expect(p.error()).toMatch(/HQPlayer|indisponible/);
      expect(playbackStart).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("keeps pause, Stop and mode switching available when the active DAC has disappeared", async () => {
  await createRoot(async (dispose) => {
    const p = player(),
      device = "@dop/coreaudio:fixture";
    const active = { ...idlePlayback, status: "playing", reference: "track:one", total: 1, device };
    try {
      await select(p);
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.start(tracks, album, "Artist");
      vi.mocked(playbackOutputs).mockResolvedValueOnce([]);
      const refreshing = p.discover();
      await vi.advanceTimersByTimeAsync(1000);
      await refreshing;
      expect(p.canStart("track:one")).toBe(false);
      expect(p.canTogglePlayback()).toBe(true);
      vi.mocked(playbackState).mockResolvedValue({ ...active, status: "paused" });
      await p.togglePlayback();
      expect(playbackControl).toHaveBeenCalledWith("pause", null);
      vi.mocked(playbackState).mockResolvedValue(idlePlayback);
      await p.action("stop");
      expect(playbackControl).toHaveBeenCalledWith("stop", null);
      await p.chooseMode("dsp");
      expect(p.policy()).toBe("dsp");
      expect(p.device()).toBe("");
    } finally {
      dispose();
    }
  });
});

it("cannot replace the new transport inventory with a late refresh of the old route", async () => {
  await createRoot(async (dispose) => {
    const p = player();
    let stop!: (value: unknown) => void, finishOld!: (value: unknown) => void;
    try {
      await select(p);
      vi.mocked(playbackControl).mockReturnValueOnce(
        new Promise((resolve) => {
          stop = resolve;
        }),
      );
      vi.mocked(playbackOutputs)
        .mockReturnValueOnce(
          new Promise((resolve) => {
            finishOld = resolve;
          }),
        )
        .mockResolvedValueOnce([{ id: "coreaudio:fixture", name: "PCM DAC", default: false }]);
      const switching = p.chooseMode("dsp");
      const refreshing = p.discover();
      await vi.advanceTimersByTimeAsync(0);
      stop(idlePlayback);
      await switching;
      finishOld([{ id: "@dop/coreaudio:fixture", name: "Old DAC", default: false, dop: true }]);
      await vi.advanceTimersByTimeAsync(1000);
      await refreshing;
      expect(p.policy()).toBe("dsp");
      expect(p.outputs().map((output) => output.id)).toEqual(["coreaudio:fixture"]);
      expect(p.device()).toBe("coreaudio:fixture");
    } finally {
      dispose();
    }
  });
});

it.each(
  (["bit-perfect", "dop"] as const).flatMap((exclusive) =>
    (["dsp", "without-effects"] as const).map((pcm) => ({ exclusive, pcm })),
  ),
)(
  "resumes the stopped occurrence and shuffle position after $exclusive → $pcm",
  async ({ exclusive, pcm }) => {
    await createRoot(async (dispose) => {
      const rows = [...tracks, { ...tracks[0]!, reference: "track:two", title: "Second" }];
      const playing = {
        ...idlePlayback,
        status: "playing" as const,
        reference: "track:two",
        index: 1,
        total: 2,
        queue: [1, 0],
        queue_id: 31,
        position_ms: 2300,
        duration_ms: 5000,
        shuffled: true,
        repeat: "all" as const,
      };
      vi.mocked(getRuntimeInfo).mockResolvedValue({
        ...runtime,
        capabilities: ["native_dsd_dop", "native_integer_pcm", "native_playback_resume"],
      });
      vi.mocked(playbackState).mockResolvedValue(playing);
      const p = player();
      try {
        await p.chooseMode("dsp");
        await p.start(rows, album, "Artist", 1);
        const stopped = { ...playing, status: "idle" as const, position_ms: 2500 };
        vi.mocked(playbackControl).mockImplementation(async (command) =>
          command === "stop" ? stopped : idlePlayback,
        );
        vi.mocked(playbackState).mockResolvedValue(stopped);
        await p.chooseMode(exclusive);
        expect(p.state().status).toBe("idle");
        expect(p.state().position_ms).toBe(2500);
        expect(p.canTogglePlayback()).toBe(false);
        await p.chooseMode(pcm);
        expect(p.state().position_ms).toBe(2500);
        // Repeated choices without replaying must retain the same prepared cursor.
        await p.chooseMode(exclusive);
        await p.chooseMode(pcm);
        expect(p.state().position_ms).toBe(2500);
        expect(p.queue().map((row) => row.reference)).toEqual(["track:two", "track:one"]);
        vi.mocked(playbackStart).mockClear();
        vi.mocked(playbackStart).mockResolvedValue({ ...playing, position_ms: 2500 });
        await p.togglePlayback();
        expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
          ["track:one", "track:two"],
          "",
          1,
          pcm,
          { positionMs: 2500, order: [1, 0], shuffled: true },
        );
        expect(playbackControl).toHaveBeenCalledWith("repeat", "all");
        expect(p.state().position_ms).toBe(2500);
      } finally {
        dispose();
      }
    });
  },
);
