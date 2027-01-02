import { t } from "../i18n";
import { createSavedSettings } from "./saved-settings";
import {
  activateInterfaceProfile,
  interfacePreferences,
  interfaceProfileIdentity,
} from "./account-preferences";
import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { readCollectionPlayback } from "./collection-playback";
import type { AccountSession } from "./server";
import { playbackDisplay } from "./playback-display";
import { createQueueLyrics } from "./queue-lyrics-controller";
import { referenceSource } from "./sources";
import { idlePlayback } from "./playback-state";
import {
  getRuntimeInfo,
  playbackAppend,
  playbackState,
  playbackStart,
  playbackControl,
  playbackOutputs,
  requestAede,
} from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  getRuntimeInfo: vi.fn(),
  playbackAppend: vi.fn(),
  playbackState: vi.fn(),
  playbackStart: vi.fn(),
  playbackControl: vi.fn(),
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
const tracks = [
  { reference: "track:one", title: "First", duration_ms: 5000, analyses: [] },
  { reference: "track:two", title: "Second", duration_ms: 5000, analyses: [] },
];
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("does not poll or play offline and sends the complete queue with the selected start index", async () => {
  await createRoot(async (dispose) => {
    let connected = false;
    const player = createPlayback(() => connected);
    await vi.advanceTimersByTimeAsync(10000);
    await player.start(tracks, album, "Artist");
    expect(playbackStart).not.toHaveBeenCalled();
    expect(playbackState).not.toHaveBeenCalled();
    connected = true;
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:two",
      total: 2,
      index: 1,
      position_ms: 1234,
    });
    await player.start(tracks, album, "Artist", 1);
    expect(playbackStart).toHaveBeenCalledWith(
      ["track:one", "track:two"],
      "",
      1,
      "without-effects",
    );
    expect(player.current()?.title).toBe("Second");
    expect(player.state().position_ms).toBe(1234);
    await player.action("pause");
    expect(playbackControl).toHaveBeenCalledWith("pause", null);
    dispose();
  });
});
it("rejects a late native result after logout and leaves no playback poll", async () => {
  await createRoot(async (dispose) => {
    let complete!: (v: unknown) => void;
    vi.mocked(playbackState).mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const player = createPlayback(() => true);
    const pending = player.start(tracks, album, "Artist");
    await vi.waitFor(() => expect(playbackState).toHaveBeenCalledOnce());
    player.reset();
    complete({ ...idlePlayback, status: "playing", reference: "track:one", total: 2 });
    await pending;
    await vi.advanceTimersByTimeAsync(10000);
    expect(player.state().status).toBe("idle");
    expect(player.current()).toBeUndefined();
    expect(playbackState).toHaveBeenCalledOnce();
    dispose();
  });
});
it.each(["startup", "active poll"] as const)(
  "recovers from an unavailable playback snapshot during %s without replaying Start",
  async (when) => {
    await createRoot(async (dispose) => {
      const playing = {
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        queue: [0, 1],
        position_ms: 1200,
      };
      try {
        if (when === "active poll") vi.mocked(playbackState).mockResolvedValueOnce(playing);
        vi.mocked(playbackState)
          .mockRejectedValueOnce(Error("Temporary playback snapshot failure"))
          .mockResolvedValue({ ...playing, position_ms: 1400 });
        const player = createPlayback(() => true);
        await player.start(tracks, album, "Artist");
        if (when === "active poll") await vi.advanceTimersByTimeAsync(60);
        await vi.advanceTimersByTimeAsync(500);
        expect(player.state().status).toBe("playing");
        expect(player.state().position_ms).toBe(1400);
        expect(player.queue().map((row) => row.reference)).toEqual(["track:one", "track:two"]);
        expect(player.error()).toBe("");
        expect(playbackStart).toHaveBeenCalledOnce();
      } finally {
        dispose();
      }
    });
  },
);
it("retires a scheduled playback snapshot retry after a reset", async () => {
  await createRoot(async (dispose) => {
    try {
      vi.mocked(playbackState)
        .mockResolvedValueOnce({
          ...idlePlayback,
          status: "playing",
          reference: "track:one",
          total: 2,
        })
        .mockRejectedValueOnce(Error("Temporary playback snapshot failure"));
      const player = createPlayback(() => true);
      await player.start(tracks, album, "Artist");
      await vi.advanceTimersByTimeAsync(60);
      player.reset();
      await vi.advanceTimersByTimeAsync(2000);
      expect(playbackState).toHaveBeenCalledTimes(2);
      expect(player.state().status).toBe("idle");
    } finally {
      dispose();
    }
  });
});
it("keeps the final volume of a fast drag without replaying every intermediate value", async () => {
  await createRoot(async (dispose) => {
    let release!: () => void;
    vi.mocked(playbackControl)
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const player = createPlayback(() => true);
    const first = player.volume(0.1);
    await player.volume(0.2);
    await player.volume(0.3);
    release();
    await first;
    expect(playbackControl).toHaveBeenCalledTimes(2);
    expect(playbackControl).toHaveBeenLastCalledWith("volume", 0.3);
    expect(player.state().volume).toBe(0.3);
    dispose();
  });
});
it("toggles mute while retaining the latest audible volume", async () => {
  await createRoot(async (dispose) => {
    const p = createPlayback(() => true);
    await p.volume(0.7);
    await p.toggleMute();
    expect(p.state().volume).toBe(0);
    await p.toggleMute();
    expect(p.state().volume).toBe(0.7);
    await p.volume(0.2);
    await p.toggleMute();
    await p.toggleMute();
    expect(p.state().volume).toBe(0.2);
    dispose();
  });
});
it("retains countdown on the device for the identified account and publishes its account preference", () => {
  const held = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => held.get(k) ?? null,
    setItem: (k: string, v: string) => held.set(k, v),
  });
  createRoot((dispose) => {
    const p = createPlayback(() => true);
    p.identify("server:alice");
    p.toggleTime();
    expect(p.remaining()).toBe(true);
    p.reset();
    expect(p.remaining()).toBe(false);
    p.identify("server:bob");
    expect(p.remaining()).toBe(false);
    p.identify("server:alice");
    expect(p.remaining()).toBe(true);
    dispose();
  });
  vi.unstubAllGlobals();
});
it("starts server-ordered discography metadata and refuses an edition absent from cache", async () => {
  await createRoot(async (dispose) => {
    const p = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    p.setTarget("artist:one");
    vi.mocked(requestAede).mockResolvedValue({
      items: [
        {
          reference: "track:one",
          title: "First",
          release: album.reference,
          number: 1,
          album_total: 2,
        },
        {
          reference: "track:two",
          title: "Second",
          release: album.reference,
          number: 2,
          album_total: 2,
        },
      ],
    });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    await p.startReference();
    expect(requestAede).toHaveBeenCalledWith("/api/v1/presentation/playback", {
      ref: "artist:one",
    });
    expect(p.current()?.albumTotal).toBe(2);
    expect(playbackStart).toHaveBeenCalledWith(
      ["track:one", "track:two"],
      "",
      0,
      "without-effects",
    );
    vi.mocked(requestAede).mockResolvedValue({
      items: [
        {
          reference: "track:other",
          title: "Changed",
          release: "release:missing",
          number: 1,
          album_total: 1,
        },
      ],
    });
    await p.startReference();
    expect(p.error()).toMatch(/resynchronisez/);
    expect(playbackStart).toHaveBeenCalledOnce();
    dispose();
  });
});
it("stops an external source only when starting music, never on transport stop", async () => {
  await createRoot(async (dispose) => {
    const stopExternal = vi.fn();
    vi.mocked(playbackState).mockResolvedValue(idlePlayback);
    const player = createPlayback(() => true, undefined, stopExternal);
    await player.action("stop");
    expect(stopExternal).not.toHaveBeenCalled();
    await player.start(tracks, album, "Artist");
    expect(stopExternal).toHaveBeenCalledOnce();
    dispose();
  });
});

it("resumes the displayed paused album at its current track without restarting its queue", async () => {
  await createRoot(async (dispose) => {
    const current = {
      ...idlePlayback,
      reference: "track:two",
      total: 2,
      index: 1,
      position_ms: 2345,
    };
    vi.mocked(playbackState)
      .mockResolvedValueOnce({ ...current, status: "playing" })
      .mockResolvedValueOnce({ ...current, status: "paused" })
      .mockResolvedValue({ ...current, status: "playing" });
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    await player.start(tracks, album, "Artist", 1);
    await player.action("pause");
    await player.startReference(album.reference);
    expect(playbackControl).toHaveBeenLastCalledWith("resume", null);
    expect(playbackStart).toHaveBeenCalledOnce();
    expect(requestAede).not.toHaveBeenCalled();
    expect(player.state().position_ms).toBe(2345);
    dispose();
  });
});

it("shows output refresh for at least a second and admits only one discovery, without polling offline", async () => {
  await createRoot(async (dispose) => {
    let ready = false;
    const player = createPlayback(() => ready);
    await player.discover();
    expect(playbackOutputs).not.toHaveBeenCalled();
    ready = true;
    vi.mocked(playbackOutputs).mockResolvedValue([{ id: "one", name: "Output", default: true }]);
    const pending = player.discover();
    expect(player.discovering()).toBe(true);
    await player.discover();
    expect(playbackOutputs).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(999);
    expect(player.discovering()).toBe(true);
    expect(player.outputs()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(player.discovering()).toBe(false);
    dispose();
  });
});
it("ends refresh visibly on failure and discards an old session's late outputs", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    vi.mocked(playbackOutputs).mockRejectedValueOnce(Error("Host unavailable"));
    const failed = player.discover();
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    expect(player.error()).toBe("Host unavailable");
    expect(player.discovering()).toBe(false);
    let complete!: (value: unknown) => void;
    vi.mocked(playbackOutputs).mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const late = player.discover();
    player.reset();
    expect(player.discovering()).toBe(false);
    complete([{ id: "old", name: "Old", default: false }]);
    await vi.advanceTimersByTimeAsync(1000);
    await late;
    expect(player.outputs()).toEqual([]);
    expect(player.error()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
    dispose();
  });
});
it("retains queue row identities across clock polls and updates them only when occurrence order changes", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      index: 0,
      queue: [0, 1],
      position_ms: 100,
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist");
    const rows = player.queue();
    await vi.advanceTimersByTimeAsync(120);
    expect(player.queue()).toBe(rows);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      index: 0,
      queue: [1, 0],
      position_ms: 400,
    });
    await vi.advanceTimersByTimeAsync(120);
    expect(player.queue().map((row) => row.index)).toEqual([1, 0]);
    expect(player.queue()[0]).toBe(rows[1]);
    expect(player.queue()[1]).toBe(rows[0]);
    dispose();
  });
});

it("stops playback when moving to HQPlayer and sends the engine mute toggle", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackControl).mockResolvedValue(null);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Fixture");
    vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback });
    await player.chooseOutput("@hqplayer");
    expect(playbackControl).toHaveBeenCalledWith("stop", "@hqplayer");
    expect(player.device()).toBe("@hqplayer");
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      device: "@hqplayer",
    });
    await player.start(tracks, album, "Fixture");
    await player.toggleMute();
    expect(playbackControl).toHaveBeenCalledWith("mute", null);
    dispose();
  });
});

it("releases an ended HQPlayer queue before configuring and starting a local output", async () => {
  await createRoot(async (dispose) => {
    let ownsHq = false;
    vi.mocked(playbackControl).mockImplementation(async (command) => {
      if (command === "stop") ownsHq = false;
      else if (ownsHq && command === "crossfade")
        throw new Error("Commande HQPlayer non prise en charge.");
      return null;
    });
    vi.mocked(playbackStart).mockImplementation(async (_tracks, output) => {
      ownsHq = output === "@hqplayer";
    });
    vi.mocked(playbackState).mockImplementation(async () =>
      ownsHq
        ? {
            ...idlePlayback,
            status: "ended",
            reference: "track:two",
            total: 2,
            index: 1,
            device: "@hqplayer",
            policy: "hqplayer",
          }
        : { ...idlePlayback },
    );
    const player = createPlayback(() => true);
    try {
      await player.chooseOutput("@hqplayer");
      await player.start(tracks, album, "Fixture");
      expect(player.state().status).toBe("ended");
      vi.mocked(playbackStart).mockClear();
      vi.mocked(playbackControl).mockClear();
      await player.chooseOutput("local-output");
      await player.start(tracks, album, "Fixture");
      expect(playbackStart).toHaveBeenCalledWith(
        ["track:one", "track:two"],
        "local-output",
        0,
        "without-effects",
      );
      expect(vi.mocked(playbackControl).mock.calls[0]).toEqual(["stop", "local-output"]);
      expect(player.error()).toBe("");
    } finally {
      dispose();
    }
  });
});

it.each(["refused", "retired"] as const)(
  "keeps output ownership scoped when an ended HQPlayer retirement is %s",
  async (outcome) => {
    await createRoot(async (dispose) => {
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "ended",
        reference: "track:two",
        total: 2,
        index: 1,
        device: "@hqplayer",
        policy: "hqplayer",
      });
      const player = createPlayback(() => true);
      try {
        await player.chooseOutput("@hqplayer");
        await player.start(tracks, album, "Fixture");
        vi.mocked(playbackStart).mockClear();
        let refuse!: (reason: Error) => void;
        vi.mocked(playbackControl).mockImplementationOnce(
          () =>
            new Promise((_, reject) => {
              refuse = reject;
            }),
        );
        const switching = player.chooseOutput("local-output");
        expect(player.busy()).toBe(true);
        if (outcome === "retired") player.reset();
        refuse(new Error("HQPlayer unavailable"));
        await switching;
        expect(player.device()).toBe(outcome === "retired" ? "" : "@hqplayer");
        expect(player.error()).toBe(outcome === "retired" ? "" : "HQPlayer unavailable");
        expect(player.busy()).toBe(false);
        expect(playbackStart).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    });
  },
);

it("does not start audio when logout occurs during preference configuration", async () => {
  await createRoot(async (dispose) => {
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const player = createPlayback(() => true);
    const pending = player.start(tracks, album, "Artist");
    await Promise.resolve();
    player.reset();
    release();
    await pending;
    expect(playbackStart).not.toHaveBeenCalled();
    expect(playbackState).not.toHaveBeenCalled();
    dispose();
  });
});

it("changes crossfade duration without changing the current DSP policy or restarting playback", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist");
    vi.mocked(playbackControl).mockClear();
    await player.chooseCrossfade(3000);
    expect(player.policy()).toBe("without-effects");
    expect(playbackControl).toHaveBeenCalledExactlyOnceWith("crossfade", 3000);
    expect(playbackStart).toHaveBeenCalledOnce();
    expect(player.crossfade()).toBe(3000);
    dispose();
  });
  vi.unstubAllGlobals();
});

it("allows offline preemptive mute and volume, then applies the retained value before starting audio", async () => {
  await createRoot(async (dispose) => {
    let ready = false;
    const player = createPlayback(() => ready);
    await player.volume(0.23);
    await player.toggleMute();
    expect(player.state().volume).toBe(0);
    expect(playbackControl).not.toHaveBeenCalled();
    player.reset();
    expect(player.state().volume).toBe(0);
    ready = true;
    vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, volume: 0 });
    await player.start(tracks, album, "Artist");
    expect(playbackControl).toHaveBeenCalledWith("volume", 0);
    expect(vi.mocked(playbackControl).mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(playbackStart).mock.invocationCallOrder[0]!,
    );
    await player.toggleMute();
    expect(player.state().volume).toBe(0.23);
    dispose();
  });
});

it("keeps playback controls responsive while a crossfade write is pending", async () => {
  await createRoot(async (dispose) => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      index: 0,
      position_ms: 1234,
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist");
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementation(async (command) => {
      if (command === "crossfade")
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
    });
    const write = player.chooseCrossfade(3000);
    try {
      expect(player.crossfade()).toBe(3000);
      expect(player.busy()).toBe(false);
      expect(player.state().status).toBe("playing");
      expect(player.state().position_ms).toBe(1234);
    } finally {
      finish();
      await write;
      dispose();
      vi.unstubAllGlobals();
    }
  });
});

it("keeps account audio restoration active across transport resets until disposal", () => {
  const values = new Map<string, string>();
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, raw: string) => values.set(key, raw),
  });
  try {
    createRoot((dispose) => {
      const player = createPlayback(() => true);
      player.reset();
      interfacePreferences.setItem(
        "phemios.audio.v1",
        JSON.stringify({ crossfadeMs: 3000, repeat: "all", policy: "dsp" }),
      );
      events.dispatchEvent(new Event("phemios-settings-loaded"));
      expect(player.crossfade()).toBe(3000);
      expect(player.policy()).toBe("dsp");
      player.reset();
      interfacePreferences.setItem(
        "phemios.audio.v1",
        JSON.stringify({ crossfadeMs: 1000, repeat: "off", policy: "without-effects" }),
      );
      events.dispatchEvent(new Event("phemios-settings-loaded"));
      expect(player.crossfade()).toBe(1000);
      expect(player.policy()).toBe("without-effects");
      dispose();
      interfacePreferences.setItem(
        "phemios.audio.v1",
        JSON.stringify({ crossfadeMs: 9000, repeat: "one", policy: "dsp" }),
      );
      events.dispatchEvent(new Event("phemios-settings-loaded"));
      expect(player.crossfade()).toBe(1000);
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it("does not apply a pending crossfade acknowledgement or failure to a replaced interface profile", async () => {
  for (const failed of [false, true]) {
    const values = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    await createRoot(async (dispose) => {
      activateInterfaceProfile("alice", (value) => value);
      const player = createPlayback(() => true);
      let complete!: () => void;
      vi.mocked(playbackControl).mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            complete = () => (failed ? reject(new Error("Alice obsolete action")) : resolve());
          }),
      );
      const pending = player.chooseCrossfade(3000);
      activateInterfaceProfile("bob", (value) => value);
      const bob = { crossfadeMs: 5000, repeat: "off", policy: "without-effects" };
      interfacePreferences.setItem("phemios.audio.v1", JSON.stringify(bob));
      window.dispatchEvent(new Event("phemios-settings-loaded"));
      try {
        complete();
        await pending;
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!)).toEqual(bob);
        expect(player.crossfade()).toBe(5000);
        expect(player.error()).toBe("");
      } finally {
        dispose();
        vi.unstubAllGlobals();
      }
    });
  }
});

it("does not rewrite a preceding account's duration slot during new-profile hydration", () => {
  const values = new Map<string, string>([["phemios.playback-time:server:alice", "remaining"]]);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  createRoot((dispose) => {
    try {
      activateInterfaceProfile("alice", (value) => value);
      const player = createPlayback(() => false);
      player.identify("server:alice");
      expect(player.remaining()).toBe(true);
      activateInterfaceProfile("bob", (value) => value);
      window.dispatchEvent(new Event("phemios-settings-loaded"));
      expect(player.remaining()).toBe(false);
      expect(values.get("phemios.playback-time:server:alice")).toBe("remaining");
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  });
});

it("publishes the replacement album metadata and rejects a prior track poll after switching selections", async () => {
  await createRoot(async (dispose) => {
    const nextAlbum = { ...album, reference: "release:next", title: "Next release" };
    const player = createPlayback(
      () => true,
      () => ({ albums: [album, nextAlbum], artists: [] }),
    );
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    await player.start(tracks, album, "First artist");
    let oldReply!: (value: unknown) => void;
    vi.mocked(playbackState).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          oldReply = resolve;
        }),
    );
    await vi.advanceTimersByTimeAsync(60);
    vi.mocked(requestAede).mockResolvedValueOnce({
      items: [
        {
          reference: "track:next",
          title: "New title",
          release: nextAlbum.reference,
          number: 1,
          album_total: 1,
        },
      ],
    });
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:next",
      total: 1,
      queue: [0],
    });
    await player.startReference(nextAlbum.reference);
    expect(player.current()?.title).toBe("New title");
    expect(player.current()?.album).toBe(nextAlbum);
    oldReply({ ...idlePlayback, status: "playing", reference: "track:one", total: 2 });
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(player.current()?.title).toBe("New title");
    expect(player.current()?.album).toBe(nextAlbum);
    expect(player.queue().map((row) => row.reference)).toEqual(["track:next"]);
    dispose();
  });
});

it("publishes a shorter replacement selection atomically with native state for actual queue consumers", async () => {
  await createRoot(async (dispose) => {
    const nextAlbum = { ...album, reference: "release:next", title: "Next release" };
    const player = createPlayback(
      () => true,
      () => ({ albums: [album, nextAlbum], artists: [] }),
    );
    const session = {
      server: "http://127.0.0.1:8787",
      account: { id: "fixture", username: "fixture", role: "auditor" as const },
    };
    createQueueLyrics({
      queue: player.queue,
      sessionFor: (reference) => {
        referenceSource(reference);
        return session;
      },
      tasks: { start: vi.fn(), jobs: () => [] },
    });
    vi.mocked(requestAede).mockImplementation(async (path, query) =>
      path.endsWith("/playback")
        ? {
            items: [
              {
                reference: "track:next",
                title: "New title",
                release: nextAlbum.reference,
                number: 1,
                album_total: 1,
              },
            ],
          }
        : { track: query?.track, lyrics: null },
    );
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      queue: [0, 1],
    });
    await player.start(tracks, album, "Artist");
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:next",
      total: 1,
      queue: [0],
    });
    await player.startReference(nextAlbum.reference);
    expect(playbackStart).toHaveBeenCalledTimes(2);
    expect(player.error()).toBe("");
    expect(player.current()?.title).toBe("New title");
    expect(player.current()?.album).toBe(nextAlbum);
    dispose();
  });
});

it("retains the last confirmed order on Stop and restarts the selected occurrence in that order", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:two",
      total: 2,
      index: 1,
      queue: [1, 0],
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist", 1);
    vi.mocked(playbackState).mockResolvedValueOnce({ ...idlePlayback });
    await player.action("stop");
    expect(player.queue().map((row) => row.reference)).toEqual(["track:two", "track:one"]);
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      index: 1,
      queue: [0, 1],
    });
    await player.playQueueOccurrence(0);
    expect(playbackStart).toHaveBeenLastCalledWith(
      ["track:two", "track:one"],
      "",
      1,
      "without-effects",
    );
    expect(player.current()?.title).toBe("First");
    expect(player.queue().map((row) => row.reference)).toEqual(["track:two", "track:one"]);
    dispose();
  });
});

it("does not restart a stopped queue after its account is reset during audio configuration", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      queue: [0, 1],
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist");
    vi.mocked(playbackState).mockResolvedValueOnce({ ...idlePlayback });
    await player.action("stop");
    vi.mocked(playbackStart).mockClear();
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const pending = player.playQueueOccurrence(0);
    await Promise.resolve();
    player.reset();
    release();
    await pending;
    expect(playbackStart).not.toHaveBeenCalled();
    expect(player.queue()).toEqual([]);
    dispose();
  });
});

it("keeps stopped local rows only while their source is admitted and preserves them on server logout", async () => {
  await createRoot(async (dispose) => {
    const localTracks = tracks.map((track) => ({
      ...track,
      reference: `track:@phemios/local/${track.reference.slice(6)}`,
    }));
    vi.mocked(playbackState)
      .mockResolvedValueOnce({
        ...idlePlayback,
        status: "playing",
        reference: localTracks[0]!.reference,
        total: 2,
        queue: [0, 1],
      })
      .mockResolvedValueOnce(idlePlayback);
    const player = createPlayback(() => true);
    await player.start(localTracks, album, "Artist");
    await player.action("stop");
    expect(player.ownsSource("server")).toBe(false);
    if (player.ownsSource("server")) player.reset();
    expect(player.queue().map((row) => row.reference)).toEqual(
      localTracks.map((track) => track.reference),
    );
    expect(player.ownsSource("local")).toBe(true);
    if (player.ownsSource("local")) player.reset();
    expect(player.queue()).toEqual([]);
    expect(player.ownsSource("server")).toBe(false);
    expect(player.ownsSource("local")).toBe(false);
    dispose();
  });
});

it("clears stopped server rows on exact account replacement without consuming local playback", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState)
      .mockResolvedValueOnce({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        queue: [0, 1],
      })
      .mockResolvedValueOnce(idlePlayback);
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Private collection owner");
    await player.action("stop");
    expect(player.ownsSource("local")).toBe(false);
    expect(player.ownsSource("server")).toBe(true);
    if (player.ownsSource("server")) player.reset();
    expect(player.queue()).toEqual([]);
    await player.playQueueOccurrence(0);
    expect(playbackStart).toHaveBeenCalledOnce();
    dispose();
  });
});

it("invalidates a pending presentation before account replacement can replay its private selection", async () => {
  await createRoot(async (dispose) => {
    let resolve!: (value: unknown) => void;
    vi.mocked(requestAede).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    const pending = player.startReference("collection:@phemios/local/private");
    expect(player.ownsSource("local")).toBe(true);
    expect(player.ownsSource("server")).toBe(false);
    if (player.ownsSource("local")) player.reset();
    resolve({
      items: [
        {
          reference: "track:one",
          title: "First",
          release: album.reference,
          number: 1,
          album_total: 1,
        },
      ],
    });
    await pending;
    expect(playbackStart).not.toHaveBeenCalled();
    expect(player.queue()).toEqual([]);
    dispose();
  });
});

it.each(["complete", "reset"])(
  "serializes delayed collection admission and preserves its source: %s",
  async (change) => {
    await createRoot(async (dispose) => {
      let finish!: (value: unknown) => void;
      const read = vi.fn(
        () =>
          new Promise<unknown>((resolve) => {
            finish = resolve;
          }),
      );
      const player = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const pending = player.readSelection(read, "local");
      expect(player.busy()).toBe(true);
      expect(player.ownsSource("local")).toBe(true);
      await player.startReference(album.reference);
      expect(requestAede).not.toHaveBeenCalled();
      if (change === "reset") player.reset();
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 1,
        index: 0,
        queue: [0],
      });
      finish({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 2,
          },
        ],
      });
      await pending;
      expect(playbackStart).toHaveBeenCalledTimes(change === "complete" ? 1 : 0);
      expect(player.busy()).toBe(false);
      dispose();
    });
  },
);

it("keeps existing playback polling during delayed selection preparation and cancellation", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      index: 0,
      queue: [0, 1],
    });
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    await player.start(tracks, album, "Artist");
    let finish!: (value: unknown) => void;
    const pending = player.readSelection(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      "server",
    );
    const before = vi.mocked(playbackState).mock.calls.length;
    await vi.advanceTimersByTimeAsync(180);
    expect(vi.mocked(playbackState).mock.calls.length).toBeGreaterThan(before);
    finish(undefined);
    await pending;
    const canceled = vi.mocked(playbackState).mock.calls.length;
    await vi.advanceTimersByTimeAsync(180);
    expect(vi.mocked(playbackState).mock.calls.length).toBeGreaterThan(canceled);
    expect(playbackStart).toHaveBeenCalledTimes(1);
    dispose();
  });
});

describe("queue additions", () => {
  beforeEach(() =>
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }),
  );
  afterEach(() => vi.unstubAllGlobals());
  // Anonymous controllers keep prepared rows in memory; no account owns a persisted bookmark.
  it("starts an anonymous controller empty while retaining its own prepared queue", async () => {
    await createRoot(async (dispose) => {
      const first = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      vi.mocked(requestAede).mockResolvedValue({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 1,
          },
        ],
      });
      const added = await first.appendReference("track:one");
      expect(added, first.error()).toBe(1);
      first.setTarget("");
      expect(first.queue().map((row) => row.reference)).toEqual(["track:one"]);
      expect(first.canTogglePlayback()).toBe(true);
      expect(playbackStart).not.toHaveBeenCalled();
      const next = createPlayback(() => true);
      expect(next.queue()).toEqual([]);
      expect(next.state().status).toBe("idle");
      expect(next.canTogglePlayback()).toBe(false);
      expect(first.queue()).toHaveLength(1);
      expect(playbackState).not.toHaveBeenCalled();
      dispose();
    });
  });

  it("appends occurrences without restarting output and retains paused clock and edited order", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const active = {
        ...idlePlayback,
        status: "paused",
        reference: "track:two",
        index: 1,
        total: 2,
        queue: [1, 0],
        queue_id: 42,
        position_ms: 1234,
      };
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.start(tracks, album, "Artist");
      vi.mocked(playbackState).mockResolvedValue({ ...active, total: 4, queue: [1, 0, 2, 3] });
      const count = await p.appendSelection(
        async () => ({
          items: [0, 1].map(() => ({
            reference: "track:three",
            title: "Third",
            release: album.reference,
            number: 1,
            album_total: 1,
          })),
        }),
        "server",
      );
      expect(count).toBe(2);
      expect(playbackAppend).toHaveBeenCalledWith(42, 2, ["track:three", "track:three"]);
      expect(playbackStart).toHaveBeenCalledTimes(1);
      expect(p.queue().map((r) => r.reference)).toEqual([
        "track:two",
        "track:one",
        "track:three",
        "track:three",
      ]);
      expect(p.state().status).toBe("paused");
      expect(p.state().position_ms).toBe(1234);
      expect(p.current()?.reference).toBe("track:two");
      dispose();
    });
  });
  it("stages an idle queue without starting audio and clears additions on logout", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const row = {
        reference: "track:three",
        title: "Third",
        release: album.reference,
        number: 1,
        album_total: 1,
      };
      expect(await p.appendSelection(async () => ({ items: [row] }), "server")).toBe(1);
      expect(p.queue().length).toBe(1);
      expect(p.state().status).toBe("idle");
      expect(p.current()).toBeUndefined();
      expect(playbackDisplay(p.current(), p.state(), p.queue())?.album).toBe(album);
      expect(playbackDisplay(p.current(), p.state(), p.queue())).toMatchObject({
        title: "Third",
        artist: "Artiste inconnu",
      });
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackAppend).not.toHaveBeenCalled();
      p.reset();
      expect(p.queue()).toEqual([]);
      expect(playbackDisplay(p.current(), p.state(), p.queue())).toBeUndefined();
      dispose();
    });
  });
  it("refuses additions while HQPlayer is selected before reading a source", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      await p.chooseOutput("@hqplayer");
      const load = vi.fn(async () => ({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 1,
          },
        ],
      }));
      try {
        await expect(p.appendSelection(load, "server")).rejects.toThrow("HQPlayer");
        expect(load).not.toHaveBeenCalled();
        expect(p.queue()).toEqual([]);
        expect(playbackAppend).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    });
  });
  it("rechecks the selected output after an addition finishes resolving", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      let complete!: (value: unknown) => void;
      const pending = p.appendSelection(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          }),
        "server",
      );
      await p.chooseOutput("@hqplayer");
      complete({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 1,
          },
        ],
      });
      try {
        await expect(pending).rejects.toThrow("HQPlayer");
        expect(p.queue()).toEqual([]);
        expect(playbackAppend).not.toHaveBeenCalled();
        expect(p.appending()).toBe(false);
      } finally {
        dispose();
      }
    });
  });
  it("rejects late addition after owner replacement and refuses mixed origins before resolving", async () => {
    await createRoot(async (dispose) => {
      let owner: import("./server").AccountSession | undefined = {
        account: { id: "owner", username: "example", role: "user" },
        server: "fixture",
      };
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
        () => {},
        () => owner,
      );
      let resolve!: (value: unknown) => void;
      const pending = p.appendSelection(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
        "server",
      );
      owner = undefined;
      resolve({
        items: [
          {
            reference: "track:three",
            title: "Third",
            release: album.reference,
            number: 1,
            album_total: 1,
          },
        ],
      });
      expect(await pending).toBe(0);
      expect(p.queue()).toEqual([]);
      expect(playbackAppend).not.toHaveBeenCalled();
      dispose();
    });
  });
  it("refuses another source without resolving or replacing the retained queue", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      await p.appendSelection(
        async () => ({
          items: [
            {
              reference: "track:three",
              title: "Third",
              release: album.reference,
              number: 1,
              album_total: 1,
            },
          ],
        }),
        "server",
      );
      const load = vi.fn();
      await expect(p.appendSelection(load, "local")).rejects.toThrow("origines");
      expect(load).not.toHaveBeenCalled();
      expect(p.queue()).toHaveLength(1);
      dispose();
    });
  });
  it("keeps pause available while resolving additions and appends to the same paused visit", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const active = {
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        queue: [0, 1],
        queue_id: 42,
        position_ms: 1234,
      };
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.start(tracks, album, "Artist");
      let resolve!: (v: unknown) => void;
      const adding = p.appendSelection(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
        "server",
      );
      expect(p.busy()).toBe(false);
      expect(p.appending()).toBe(true);
      vi.mocked(playbackState).mockResolvedValue({ ...active, status: "paused" });
      await p.action("pause");
      expect(playbackControl).toHaveBeenCalledWith("pause", null);
      vi.mocked(playbackState).mockResolvedValue({
        ...active,
        status: "paused",
        total: 3,
        queue: [0, 1, 2],
      });
      resolve({
        items: [
          {
            reference: "track:three",
            title: "Third",
            release: album.reference,
            number: 1,
            album_total: 1,
          },
        ],
      });
      expect(await adding).toBe(1);
      expect(p.state().status).toBe("paused");
      expect(p.state().position_ms).toBe(1234);
      expect(playbackStart).toHaveBeenCalledOnce();
      dispose();
    });
  });
  it("appends an album as an ordered audio and video program without starting playback", async () => {
    await createRoot(async (dispose) => {
      try {
        const owner = { account: { role: "user" } } as AccountSession;
        const deferAppend = vi.fn(
          async (rows: import("./playback-selection").PlayableSelection[]) => rows.length,
        );
        const player = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
          undefined,
          () => owner,
          undefined,
          { native: () => false, allowed: () => true, deferAppend },
        );
        vi.mocked(requestAede).mockImplementation(async (path) => {
          if (path === "/api/v1/status")
            return { capabilities: ["album_videos_v1", "album_video_visibility_v1"] };
          if (path === "/api/v1/album-videos")
            return {
              release: album.reference,
              items: [
                { id: "0000000000000003", name: "03 Live.mp4", bytes: 1, duration_ms: 5000 },
                { id: "0000000000000001", name: "01 Studio.mp4", bytes: 1, duration_ms: 4000 },
                { id: "0000000000000002", name: "02 Extra.mp4", bytes: 1, duration_ms: 3000 },
              ],
            };
          if (path === "/api/me/v1/annotation")
            return {
              reference: album.reference,
              annotation: {
                reference: album.reference,
                loved: false,
                rating: null,
                note: null,
                tags: [],
                excluded_videos: ["0000000000000002"],
              },
            };
          return {
            items: [
              {
                reference: "track:one",
                title: "First",
                release: album.reference,
                number: 1,
                album_total: 3,
              },
              {
                reference: "track:three",
                title: "Third",
                release: album.reference,
                number: 3,
                album_total: 3,
              },
            ],
          };
        });
        expect(await player.appendReference(album.reference)).toBe(4);
        expect(
          deferAppend.mock.calls[0]?.[0].map(({ title, number, albumTotal }) => [
            title,
            number,
            albumTotal,
          ]),
        ).toEqual([
          ["First", 1, 6],
          ["Third", 3, 6],
          ["Studio", 4, 6],
          ["Live", 6, 6],
        ]);
        expect(playbackStart).not.toHaveBeenCalled();
        expect(playbackAppend).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    });
  });
  it.each(
    [true, false].flatMap((cached) =>
      [undefined, "local", "server"].map((source) => [cached, source] as const),
    ),
  )(
    "appends the two remaining clips when the audio track and one bonus clip are excluded (cached edition=%s, source=%s)",
    async (cached, source) => {
      await createRoot(async (dispose) => {
        try {
          const edition = {
            ...album,
            reference: source ? `release:@phemios/${source}/ep` : album.reference,
            artist: source ? `artist:@phemios/${source}/portishead` : null,
          };
          const owner = { account: { role: "user" } } as AccountSession;
          const deferAppend = vi.fn(
            async (rows: import("./playback-selection").PlayableSelection[]) => rows.length,
          );
          const player = createPlayback(
            () => true,
            () => ({ albums: cached ? [{ ...edition, trackCount: 1 }] : [], artists: [] }),
            undefined,
            () => owner,
            undefined,
            { native: () => false, allowed: () => true, deferAppend },
          );
          vi.mocked(requestAede).mockImplementation(async (path) => {
            if (path === "/api/v1/status")
              return {
                capabilities: [
                  "album_track_visibility",
                  "album_videos_v1",
                  "album_video_visibility_v1",
                ],
              };
            if (path === "/api/v1/album")
              return {
                reference: edition.reference,
                title: edition.title,
                kind: "release",
                album_artist: edition.artist,
                year: edition.year,
                tracks: [source ? `track:@phemios/${source}/excluded` : "track:excluded"],
                release_group: null,
                labels: [],
                cover_path: null,
              };
            if (path === "/api/v1/album-videos")
              return {
                release: edition.reference,
                items: [1, 2, 3].map((n) => ({
                  id: String(n).padStart(16, "0"),
                  name: `0${n} Clip ${n}.mp4`,
                  bytes: 800,
                  duration_ms: 1000,
                })),
              };
            if (path === "/api/me/v1/annotation")
              return {
                reference: edition.reference,
                annotation: {
                  reference: edition.reference,
                  loved: false,
                  rating: null,
                  note: null,
                  tags: [],
                  excluded_videos: ["0000000000000001"],
                },
              };
            return { items: [] };
          });
          expect(await player.appendReference(edition.reference)).toBe(2);
          expect(player.error()).toBe("");
          expect(
            deferAppend.mock.calls[0]?.[0].map(({ title, number, albumTotal }) => [
              title,
              number,
              albumTotal,
            ]),
          ).toEqual([
            ["Clip 2", 3, 4],
            ["Clip 3", 4, 4],
          ]);
          expect(playbackStart).not.toHaveBeenCalled();
          expect(playbackAppend).not.toHaveBeenCalled();
        } finally {
          dispose();
        }
      });
    },
  );
  it("adds a contextual artist through the canonical selection without starting playback", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      vi.mocked(requestAede).mockResolvedValue({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 2,
          },
          {
            reference: "track:two",
            title: "Second",
            release: album.reference,
            number: 2,
            album_total: 2,
          },
        ],
      });
      expect(await p.appendReference("artist:example")).toBe(2);
      expect(requestAede).toHaveBeenCalledWith("/api/v1/presentation/playback", {
        ref: "artist:example",
      });
      expect(p.queue().map((row) => row.reference)).toEqual(["track:one", "track:two"]);
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackAppend).not.toHaveBeenCalled();
      dispose();
    });
  });
  it.each(["idle", "playing", "paused"])(
    "adds only the chosen track from an album-context response while %s",
    async (status) => {
      await createRoot(async (dispose) => {
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        const active = {
          ...idlePlayback,
          status,
          reference: "track:one",
          total: 2,
          queue: [0, 1],
          queue_id: 42,
          position_ms: 1234,
        };
        if (status !== "idle") {
          vi.mocked(playbackState).mockResolvedValue(active);
          await p.start(tracks, album, "Artist");
          vi.mocked(playbackState).mockResolvedValue({ ...active, total: 3, queue: [0, 1, 2] });
        }
        vi.mocked(requestAede).mockResolvedValue({
          items: tracks.map((track, index) => ({
            reference: track.reference,
            title: track.title,
            release: album.reference,
            number: index + 1,
            album_total: tracks.length,
          })),
        });
        const starts = vi.mocked(playbackStart).mock.calls.length;
        expect(await p.appendReference("track:two")).toBe(1);
        expect(requestAede).toHaveBeenCalledWith("/api/v1/presentation/playback", {
          ref: "track:two",
        });
        expect(p.queue().map((row) => row.reference)).toEqual(
          status === "idle" ? ["track:two"] : ["track:one", "track:two", "track:two"],
        );
        expect(p.queue().at(-1)).toMatchObject({ number: 2, albumTotal: 2 });
        expect(playbackStart).toHaveBeenCalledTimes(starts);
        if (status === "idle") expect(playbackAppend).not.toHaveBeenCalled();
        else {
          expect(playbackAppend).toHaveBeenCalledWith(42, 2, ["track:two"]);
          expect(p.state()).toMatchObject({ status, position_ms: 1234, reference: "track:one" });
        }
        dispose();
      });
    },
  );
  it.each(["release:one", "artist:one", ""])(
    "starts only the staged seventh track from footer Play with page target %s",
    async (target) => {
      await createRoot(async (dispose) => {
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        p.setTarget(target);
        const items = Array.from({ length: 9 }, (_, index) => ({
          reference: `track:${index + 1}`,
          title: `Track ${index + 1}`,
          release: album.reference,
          number: index + 1,
          album_total: 9,
        }));
        vi.mocked(requestAede).mockResolvedValue({ items });
        expect(await p.appendReference("track:7")).toBe(1);
        expect(p.queue()).toHaveLength(1);
        expect(playbackStart).not.toHaveBeenCalled();
        vi.mocked(requestAede).mockClear();
        vi.mocked(playbackState).mockResolvedValue({
          ...idlePlayback,
          status: "playing",
          reference: "track:7",
          total: 1,
          queue: [0],
        });
        expect(p.canTogglePlayback()).toBe(true);
        await p.togglePlayback();
        expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
          ["track:7"],
          "",
          0,
          "without-effects",
        );
        expect(requestAede).not.toHaveBeenCalled();
        expect(p.queue().map((row) => row.reference)).toEqual(["track:7"]);
        expect(p.current()).toMatchObject({ reference: "track:7", number: 7, albumTotal: 9 });
        dispose();
      });
    },
  );
  it("starts a prepared list without a page target and stops an external stream only on footer Play", async () => {
    await createRoot(async (dispose) => {
      const stopExternal = vi.fn(),
        p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
          stopExternal,
        );
      await p.appendSelection(
        async () => ({
          items: [
            {
              reference: "track:two",
              title: "Second",
              release: album.reference,
              number: 2,
              album_total: 2,
            },
          ],
        }),
        "server",
      );
      expect(stopExternal).not.toHaveBeenCalled();
      expect(playbackStart).not.toHaveBeenCalled();
      expect(p.target()).toBe("");
      expect(p.canTogglePlayback()).toBe(true);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:two",
        total: 1,
        queue: [0],
      });
      await p.togglePlayback();
      expect(stopExternal).toHaveBeenCalledOnce();
      expect(stopExternal.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(playbackStart).mock.invocationCallOrder[0]!,
      );
      expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
        ["track:two"],
        "",
        0,
        "without-effects",
      );
      expect(requestAede).not.toHaveBeenCalled();
      dispose();
    });
  });
  it("uses the edited queue order from footer Play, including after Stop", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const items = tracks.map((track, index) => ({
        reference: track.reference,
        title: track.title,
        release: album.reference,
        number: index + 1,
        album_total: 2,
      }));
      p.setTarget("artist:unrelated");
      await p.appendSelection(async () => ({ items }), "server");
      await p.action("queue", { queue_id: p.state().queue_id, order: [1, 0] });
      const active = {
        ...idlePlayback,
        status: "playing",
        reference: "track:two",
        total: 2,
        queue: [0, 1],
      };
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.togglePlayback();
      expect(playbackStart).toHaveBeenLastCalledWith(
        ["track:two", "track:one"],
        "",
        0,
        "without-effects",
      );
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback });
      await p.action("stop");
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.togglePlayback();
      expect(playbackStart).toHaveBeenCalledTimes(2);
      expect(playbackStart).toHaveBeenLastCalledWith(
        ["track:two", "track:one"],
        "",
        0,
        "without-effects",
      );
      expect(requestAede).not.toHaveBeenCalled();
      dispose();
    });
  });
  it("falls back to the visible album only when the queue is empty and toggles pause/resume without replacing it", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      expect(p.canTogglePlayback()).toBe(false);
      p.setTarget(album.reference);
      expect(p.canTogglePlayback()).toBe(true);
      vi.mocked(requestAede).mockResolvedValue({
        items: tracks.map((track, index) => ({
          reference: track.reference,
          title: track.title,
          release: album.reference,
          number: index + 1,
          album_total: 2,
        })),
      });
      const active = {
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        queue: [0, 1],
      };
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.togglePlayback();
      expect(requestAede).toHaveBeenCalledExactlyOnceWith("/api/v1/presentation/playback", {
        ref: album.reference,
      });
      p.setTarget("artist:unrelated");
      vi.mocked(playbackState).mockResolvedValue({ ...active, status: "paused" });
      await p.togglePlayback();
      expect(playbackControl).toHaveBeenLastCalledWith("pause", null);
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.togglePlayback();
      expect(playbackControl).toHaveBeenLastCalledWith("resume", null);
      expect(playbackStart).toHaveBeenCalledOnce();
      expect(requestAede).toHaveBeenCalledOnce();
      dispose();
    });
  });
  it("does not substitute the visible local album when the staged remote queue becomes unavailable", async () => {
    await createRoot(async (dispose) => {
      let online = true;
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
        () => {},
        undefined,
        (reference) => referenceSource(reference) === "local" || online,
      );
      await p.appendSelection(
        async () => ({
          items: [
            {
              reference: "track:one",
              title: "First",
              release: album.reference,
              number: 1,
              album_total: 2,
            },
          ],
        }),
        "server",
      );
      p.setTarget("release:@phemios/local/another");
      online = false;
      expect(p.canTogglePlayback()).toBe(false);
      await p.togglePlayback();
      expect(playbackStart).not.toHaveBeenCalled();
      expect(requestAede).not.toHaveBeenCalled();
      expect(p.queue()).toHaveLength(1);
      dispose();
    });
  });
  it("reports contextual addition failures while keeping the existing queue", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      await p.appendSelection(
        async () => ({
          items: [
            {
              reference: "track:one",
              title: "First",
              release: album.reference,
              number: 1,
              album_total: 1,
            },
          ],
        }),
        "server",
      );
      vi.mocked(requestAede).mockRejectedValue(new Error("Selection unavailable"));
      expect(await p.appendReference("release:missing")).toBe(0);
      expect(p.error()).toBe("Selection unavailable");
      expect(p.queue()).toHaveLength(1);
      expect(playbackStart).not.toHaveBeenCalled();
      dispose();
    });
  });
});

it("admits local playback independently while refusing disconnected server targets before any request", async () => {
  await createRoot(async (dispose) => {
    const local = {
      server: "http://127.0.0.1:8787",
      account: { id: "local", username: "local", role: "user" as const },
    };
    const beforeStart = vi.fn();
    const p = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
      beforeStart,
      (reference) => (referenceSource(reference) === "local" ? local : undefined),
    );
    expect(p.canStart("track:one")).toBe(false);
    expect(p.canStart("track:@phemios/local/one")).toBe(true);
    await p.startReference("track:one");
    await p.start(tracks, album, "Artist");
    const load = vi.fn();
    await p.readSelection(load, "server");
    expect(await p.appendReference("track:one")).toBe(0);
    expect(load).not.toHaveBeenCalled();
    expect(requestAede).not.toHaveBeenCalled();
    expect(playbackStart).not.toHaveBeenCalled();
    expect(beforeStart).not.toHaveBeenCalled();
    dispose();
  });
});
it("reacts to a server outage without disabling the local source and revalidates a delayed selection", async () => {
  await createRoot(async (dispose) => {
    let online = true;
    const account = {
      server: "http://127.0.0.1:8787",
      account: { id: "fixture", username: "fixture", role: "user" as const },
    };
    let complete!: (value: unknown) => void;
    const p = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
      () => {},
      () => account,
      (reference) => referenceSource(reference) === "local" || online,
    );
    expect(p.canStart("track:one")).toBe(true);
    vi.mocked(requestAede).mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const pending = p.startReference("release:one");
    online = false;
    expect(p.canStart("track:one")).toBe(false);
    expect(p.canStart("track:@phemios/local/one")).toBe(true);
    complete({
      items: [
        {
          reference: "track:one",
          title: "First",
          release: album.reference,
          number: 1,
          album_total: 1,
        },
      ],
    });
    await pending;
    expect(playbackStart).not.toHaveBeenCalled();
    expect(p.error()).toContain("indisponible");
    online = true;
    expect(p.canStart("track:one")).toBe(true);
    dispose();
  });
});
it("does not let an auditor source inherit playback permission from another source", () => {
  createRoot((dispose) => {
    const p = createPlayback(
      () => true,
      () => ({ albums: [], artists: [] }),
      () => {},
      () => ({
        server: "http://127.0.0.1:8787",
        account: { id: "fixture", username: "fixture", role: "auditor" as const },
      }),
    );
    expect(p.canStart("track:one")).toBe(false);
    dispose();
  });
});

it.each(["idle", "playing", "play"] as const)(
  "uses every page of the same collection in %s",
  async (action) => {
    const session: AccountSession = {
      server: "https://fixture.example",
      account: { id: "fixture", username: "fixture", role: "user" },
    };
    const id = "collection-" + "a".repeat(64);
    const revision = "b".repeat(32);
    const expected = Array.from({ length: 53 }, (_, index) => `track:collection-${index}`);
    const rows = expected.map((reference) => ({
      reference,
      title: reference,
      release: null,
      album_title: null,
      disc_no: null,
      track_no: null,
      album_position: null,
      duration_ms: 2000,
      analysis_available: false,
      spectrum_available: false,
    }));
    vi.mocked(requestAede).mockImplementation(async (path, query) => {
      if (path.endsWith("/collection"))
        return {
          id,
          name: "Collection",
          kind: "smart",
          revision,
          expression: "played:>=0",
          can_restore_rule: false,
        };
      expect(query?.collection_id).toBe(id);
      expect(query?.revision).toBe(revision);
      const offset = Number(query?.offset);
      return {
        items: rows.slice(offset, offset + 50),
        total: rows.length,
        scanned_at: 1,
        offset,
        limit: 50,
      };
    });
    await createRoot(async (dispose) => {
      try {
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        const load = (current: () => boolean) =>
          readCollectionPlayback({ id }, "server", session, [album], 1, current);
        if (action === "play") {
          vi.mocked(playbackState).mockResolvedValue({
            ...idlePlayback,
            status: "playing",
            reference: expected[0],
            queue: expected.map((_, i) => i),
            total: expected.length,
          });
          await p.readSelection(load, "server");
          expect(vi.mocked(playbackStart).mock.calls[0]?.[0]).toEqual(expected);
        } else if (action === "playing") {
          vi.mocked(playbackState)
            .mockResolvedValueOnce({
              ...idlePlayback,
              status: "playing",
              reference: "track:one",
              queue: [0],
              total: 1,
              queue_id: 7,
            })
            .mockResolvedValue({
              ...idlePlayback,
              status: "playing",
              reference: "track:one",
              queue: [0, ...expected.map((_, i) => i + 1)],
              total: expected.length + 1,
              queue_id: 7,
            });
          await p.start(tracks.slice(0, 1), album, "Artist");
          vi.mocked(playbackStart).mockClear();
          expect(await p.appendReference("track:@phemios/server/queue", load)).toBe(53);
          expect(playbackAppend).toHaveBeenCalledWith(7, 1, expected);
          expect(playbackStart).not.toHaveBeenCalled();
        } else {
          expect(await p.appendReference("track:@phemios/server/queue", load)).toBe(53);
          expect(playbackStart).not.toHaveBeenCalled();
          expect(p.state().status).toBe("idle");
        }
        expect(p.queue().map((row) => row.reference)).toEqual(
          action === "playing" ? ["track:one", ...expected] : expected,
        );
        expect(requestAede).toHaveBeenCalledTimes(3);
      } finally {
        dispose();
      }
    });
  },
);

describe("clearing the playback queue", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
    vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
  });
  afterEach(() => vi.unstubAllGlobals());
  it.each(["playing", "paused"])(
    "stops a %s queue before removing its occurrences and keeps output preferences",
    async (status) => {
      await createRoot(async (dispose) => {
        vi.mocked(playbackState).mockResolvedValue({
          ...idlePlayback,
          status,
          reference: "track:one",
          total: 2,
          queue: [0, 1],
          queue_id: 5,
          position_ms: 1234,
          volume: 0.7,
        });
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        await p.chooseOutput("fixture-output");
        await p.choosePolicy("dsp");
        await p.start(tracks, album, "Artist");
        let finish!: () => void;
        vi.mocked(playbackControl).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = () => resolve(idlePlayback);
            }),
        );
        const clearing = p.clearQueue();
        expect(p.clearing()).toBe(true);
        expect(p.queue()).toHaveLength(2);
        expect(playbackControl).toHaveBeenLastCalledWith("clear", null);
        finish();
        expect(await clearing).toBe(true);
        expect(p.queue()).toEqual([]);
        expect(p.current()).toBeUndefined();
        expect(p.state()).toMatchObject({ status: "idle", total: 0, reference: "", volume: 0.7 });
        expect(p.device()).toBe("fixture-output");
        expect(p.policy()).toBe("dsp");
        expect(p.clearing()).toBe(false);
        vi.mocked(playbackState).mockClear();
        await vi.advanceTimersByTimeAsync(1000);
        expect(playbackState).not.toHaveBeenCalled();
        dispose();
      });
    },
  );
  it("keeps the queue and reports a failed native stop, allowing a later retry", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      await p.appendReference("release:one", async () => ({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 2,
          },
        ],
      }));
      vi.mocked(playbackControl).mockRejectedValueOnce(new Error("Fixture stop failure"));
      expect(await p.clearQueue()).toBe(false);
      expect(p.queue()).toHaveLength(1);
      expect(p.error()).toBe("Fixture stop failure");
      expect(p.busy()).toBe(false);
      vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
      expect(await p.clearQueue()).toBe(true);
      vi.mocked(playbackControl).mockClear();
      expect(await p.clearQueue()).toBe(false);
      expect(playbackControl).not.toHaveBeenCalled();
      dispose();
    });
  });
  it.each(["resolve", "reject"])(
    "retires a late %s from an append after clearing",
    async (outcome) => {
      await createRoot(async (dispose) => {
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        const value = {
          items: [
            {
              reference: "track:one",
              title: "First",
              release: album.reference,
              number: 1,
              album_total: 2,
            },
          ],
        };
        await p.appendReference("release:one", async () => value);
        let finish!: (value: unknown) => void, fail!: (reason: Error) => void;
        const pending = p.appendReference(
          "release:one",
          () =>
            new Promise((resolve, reject) => {
              finish = resolve;
              fail = reject;
            }),
        );
        expect(await p.clearQueue()).toBe(true);
        if (outcome === "resolve") finish(value);
        else fail(new Error("Retired expansion failure"));
        expect(await pending).toBe(0);
        expect(p.queue()).toEqual([]);
        expect(p.error()).toBe("");
        dispose();
      });
    },
  );
});

describe("removing one queue occurrence", () => {
  beforeEach(() =>
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }),
  );
  afterEach(() => vi.unstubAllGlobals());
  it("keeps current metadata and consumed position while removing just one repeated occurrence", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const active = {
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 3,
        index: 0,
        queue_id: 11,
        queue: [0, 2, 1],
        position_ms: 1234,
      };
      vi.mocked(playbackState).mockResolvedValue(active);
      await p.start([tracks[0]!, tracks[0]!, tracks[1]!], album, "Artist");
      const changed = { ...active, queue: [0, 2] };
      vi.mocked(playbackControl).mockResolvedValue(changed);
      vi.mocked(playbackState).mockResolvedValue(changed);
      vi.mocked(playbackStart).mockClear();
      expect(await p.removeOccurrence(1)).toBe(true);
      expect(playbackControl).toHaveBeenLastCalledWith("remove", { queue_id: 11, index: 1 });
      expect(playbackStart).not.toHaveBeenCalled();
      expect(p.queue().map((row) => row.reference)).toEqual(["track:one", "track:two"]);
      expect(p.current()?.reference).toBe("track:one");
      expect(p.state().position_ms).toBe(1234);
      expect(await p.removeOccurrence(1)).toBe(false);
      dispose();
    });
  });
  it.each(["playing", "paused"])(
    "admits the next occurrence after removing the current %s track",
    async (status) => {
      await createRoot(async (dispose) => {
        const p = createPlayback(
          () => true,
          () => ({ albums: [album], artists: [] }),
        );
        vi.mocked(playbackState).mockResolvedValue({
          ...idlePlayback,
          status,
          total: 2,
          reference: "track:one",
          queue: [0, 1],
          queue_id: 11,
        });
        await p.start(tracks, album, "Artist");
        const changed = {
          ...idlePlayback,
          status,
          total: 2,
          index: 1,
          reference: "track:two",
          queue: [1],
          queue_id: 11,
        };
        vi.mocked(playbackControl).mockResolvedValue(changed);
        vi.mocked(playbackState).mockResolvedValue(changed);
        expect(await p.removeOccurrence(0)).toBe(true);
        expect(p.queue().map((row) => row.title)).toEqual(["Second"]);
        expect(p.current()?.title).toBe("Second");
        expect(p.state().status).toBe(status);
        dispose();
      });
    },
  );
  it("removes from a stopped/staged list, keeps its edited order and clears the final occurrence", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      const value = {
        items: [...tracks, { reference: "track:third", title: "Third" }].map((track, index) => ({
          reference: track.reference,
          title: track.title,
          release: album.reference,
          number: index + 1,
          album_total: 3,
        })),
      };
      await p.appendReference("release:one", async () => value);
      await p.action("queue", { queue_id: 0, order: [2, 1, 0] });
      vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
      expect(await p.removeOccurrence(1)).toBe(true);
      expect(p.queue().map((row) => row.title)).toEqual(["Third", "First"]);
      await p.action("queue", { queue_id: 0, order: [0, 1] });
      expect(p.queue().map((row) => row.title)).toEqual(["First", "Third"]);
      expect(await p.removeOccurrence(0)).toBe(true);
      expect(p.queue().map((row) => row.title)).toEqual(["Third"]);
      expect(p.state().status).toBe("idle");
      expect(playbackStart).not.toHaveBeenCalled();
      expect(await p.removeOccurrence(0)).toBe(true);
      expect(p.queue()).toEqual([]);
      dispose();
    });
  });
  it("keeps all occurrences on native failure", async () => {
    await createRoot(async (dispose) => {
      const p = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
      );
      await p.appendReference("release:one", async () => ({
        items: [
          {
            reference: "track:one",
            title: "First",
            release: album.reference,
            number: 1,
            album_total: 2,
          },
        ],
      }));
      vi.mocked(playbackControl).mockRejectedValue(new Error("Fixture removal failed"));
      expect(await p.removeOccurrence(0)).toBe(false);
      expect(p.queue()).toHaveLength(1);
      expect(p.error()).toBe("Fixture removal failed");
      expect(p.busy()).toBe(false);
      dispose();
    });
  });
});

it("refuses a non-empty clear acknowledgement instead of discarding a staged occurrence", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  await createRoot(async (dispose) => {
    const p = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    await p.appendReference("release:one", async () => ({
      items: [
        {
          reference: "track:one",
          title: "First",
          release: album.reference,
          number: 1,
          album_total: 2,
        },
      ],
    }));
    vi.mocked(playbackControl).mockResolvedValue({ ...idlePlayback, total: 1, queue: [0] });
    expect(await p.removeOccurrence(0)).toBe(false);
    expect(p.queue()).toHaveLength(1);
    expect(p.error()).toContain("invalide");
    dispose();
  });
  vi.unstubAllGlobals();
});

it("revokes a pending catalogue admission even when the queue is still empty", async () => {
  await createRoot(async (dispose) => {
    let resolve!: (value: unknown) => void;
    vi.mocked(requestAede).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    const pending = player.startReference(album.reference);
    expect(player.busy()).toBe(true);
    await player.revoke();
    expect(playbackControl).toHaveBeenCalledExactlyOnceWith("clear", null);
    expect(player.state().status).toBe("idle");
    expect(player.queue()).toEqual([]);
    resolve({
      items: [
        {
          reference: "track:one",
          title: "First",
          release: album.reference,
          number: 1,
          album_total: 1,
        },
      ],
    });
    await pending;
    expect(playbackStart).not.toHaveBeenCalled();
    expect(playbackState).not.toHaveBeenCalled();
    expect(player.busy()).toBe(false);
    dispose();
  });
});

it("revokes native startup immediately and rejects its late metadata without resetting output preferences", async () => {
  await createRoot(async (dispose) => {
    let resolve!: () => void;
    vi.mocked(playbackStart).mockReturnValue(
      new Promise<void>((done) => {
        resolve = done;
      }),
    );
    vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
    const player = createPlayback(() => true);
    await player.volume(0.7);
    await player.chooseOutput("fixture-output");
    const pending = player.start(tracks, album, "Artist");
    await vi.waitFor(() => expect(playbackStart).toHaveBeenCalledOnce());
    expect(player.busy()).toBe(true);
    await player.revoke();
    expect(playbackControl).toHaveBeenLastCalledWith("clear", null);
    expect(player.current()).toBeUndefined();
    expect(player.queue()).toEqual([]);
    expect(player.device()).toBe("fixture-output");
    expect(player.state().volume).toBe(0.7);
    resolve();
    await pending;
    expect(playbackState).not.toHaveBeenCalled();
    expect(player.state().status).toBe("idle");
    dispose();
  });
});

it("coalesces revocation, scrubs a busy queue before native acknowledgement and falls back to Stop on failure", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      queue: [0, 1],
    });
    const player = createPlayback(() => true);
    await player.start(tracks, album, "Artist");
    let reject!: (failure: Error) => void;
    vi.mocked(playbackControl).mockImplementation((command) =>
      command === "clear"
        ? new Promise((_, fail) => {
            reject = fail;
          })
        : Promise.resolve(undefined),
    );
    const first = player.revoke(),
      second = player.revoke();
    expect(player.queue()).toEqual([]);
    expect(player.current()).toBeUndefined();
    expect(player.state().status).toBe("idle");
    expect(player.busy()).toBe(true);
    expect(
      vi.mocked(playbackControl).mock.calls.filter(([command]) => command === "clear"),
    ).toHaveLength(1);
    reject(Error("Clear refused"));
    expect(await first).toBe(false);
    expect(await second).toBe(false);
    expect(playbackControl).toHaveBeenLastCalledWith("stop", null);
    expect(player.busy()).toBe(false);
    expect(player.error()).toBe("Clear refused");
    dispose();
  });
});

it("does not stop a replacement playback when an earlier revocation fails late", async () => {
  await createRoot(async (dispose) => {
    let reject!: (failure: Error) => void;
    vi.mocked(playbackControl).mockImplementation((command) =>
      command === "clear"
        ? new Promise((_, fail) => {
            reject = fail;
          })
        : Promise.resolve(undefined),
    );
    const player = createPlayback(() => true);
    const previous = player.revoke();
    player.reset();
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      queue: [0, 1],
    });
    await player.start(tracks, album, "Artist");
    reject(Error("Old clear refused"));
    expect(await previous).toBe(false);
    expect(vi.mocked(playbackControl).mock.calls.some(([command]) => command === "stop")).toBe(
      false,
    );
    expect(player.current()?.title).toBe("First");
    expect(player.state().status).toBe("playing");
    expect(player.error()).toBe("");
    dispose();
  });
});

it("restores the saved volume on reopening and keeps accounts separate", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  try {
    await createRoot(async (dispose) => {
      const player = createPlayback(() => false);
      await player.volume(0.27);
      dispose();
    });
    await createRoot(async (dispose) => {
      const player = createPlayback(() => false);
      expect(player.state().volume).toBe(0.27);
      dispose();
    });
    activateInterfaceProfile("other-owner", (values) => values);
    await createRoot(async (dispose) => {
      const player = createPlayback(() => false);
      expect(player.state().volume).toBe(0.5);
      dispose();
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it("does not roll back a successful output switch because an independent volume write failed", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      queue: [0, 1],
    });
    await player.start(tracks, album, "Artist");
    let finish!: (value: unknown) => void;
    vi.mocked(playbackControl).mockImplementation((command) => {
      if (command === "output")
        return new Promise((resolve) => {
          finish = resolve;
        });
      if (command === "volume") return Promise.reject(new Error("volume refused"));
      return Promise.resolve(null);
    });
    const switching = player.chooseOutput("fixture-output");
    await player.volume(0.4);
    expect(player.error()).toBe("volume refused");
    finish(null);
    await switching;
    expect(player.device()).toBe("fixture-output");
    dispose();
  });
});

it.each([false, true])(
  "rolls back an output refusal only in its original lifetime (replacement: %s)",
  async (replacement) => {
    await createRoot(async (dispose) => {
      const player = createPlayback(() => true);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        queue: [0, 1],
      });
      await player.start(tracks, album, "Artist");
      let reject!: (error: Error) => void;
      vi.mocked(playbackControl).mockImplementation((command) => {
        if (command === "output")
          return new Promise((_, fail) => {
            reject = fail;
          });
        if (command === "volume") return Promise.reject(new Error("new volume refused"));
        return Promise.resolve(null);
      });
      const switching = player.chooseOutput("old-output");
      if (replacement) {
        player.reset();
        await player.chooseOutput("new-output");
        await player.volume(0.4);
      }
      reject(new Error("old output refused"));
      await switching;
      expect(player.device()).toBe(replacement ? "new-output" : "");
      expect(player.error()).toBe(replacement ? "new volume refused" : "old output refused");
      dispose();
    });
  },
);

it("does not erase an independent volume failure when a pending crossfade succeeds", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    let finish!: (value: unknown) => void;
    vi.mocked(playbackControl).mockImplementation((command) => {
      if (command === "crossfade")
        return new Promise((resolve) => {
          finish = resolve;
        });
      if (command === "volume") return Promise.reject(new Error("volume refused"));
      return Promise.resolve(null);
    });
    const fade = player.chooseCrossfade(3000);
    await player.volume(0.4);
    expect(player.error()).toBe("volume refused");
    finish(null);
    await fade;
    expect(player.crossfade()).toBe(3000);
    expect(player.error()).toBe("volume refused");
    dispose();
  });
});

it("clears a previous fade refusal when explicitly retrying without erasing later failures", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    vi.mocked(playbackControl).mockRejectedValueOnce(new Error("fade refused"));
    await player.chooseCrossfade(3000);
    expect(player.error()).toBe("fade refused");
    expect(player.crossfade()).toBe(0);
    vi.mocked(playbackControl).mockResolvedValue(null);
    await player.chooseCrossfade(3000);
    expect(player.error()).toBe("");
    expect(player.crossfade()).toBe(3000);
    dispose();
  });
});

it.each([
  { previous: "without-effects", requested: "dsp" },
  { previous: "dsp", requested: "without-effects" },
])(
  "forwards $previous → $requested while the native source is connecting",
  async ({ previous, requested }) => {
    await createRoot(async (dispose) => {
      try {
        let nativePolicy = previous;
        vi.mocked(playbackState).mockImplementation(async () => ({
          ...idlePlayback,
          status: "connecting",
          policy: nativePolicy,
          reference: tracks[0]!.reference,
          total: tracks.length,
          queue: [0, 1],
        }));
        vi.mocked(playbackControl).mockImplementation(async (command, value) => {
          if (command === "policy") nativePolicy = String(value);
        });
        const player = createPlayback(() => true);
        await player.choosePolicy(previous);
        await player.start(tracks, album, "Artist");
        expect(player.state().status).toBe("connecting");
        expect(player.busy()).toBe(false);
        vi.mocked(playbackControl).mockClear();
        await player.choosePolicy(requested);
        expect(playbackControl).toHaveBeenCalledExactlyOnceWith("policy", requested);
        expect(player.policy()).toBe(requested);
        expect(player.state().policy).toBe(requested);
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!).policy).toBe(
          requested,
        );
        expect(playbackStart).toHaveBeenCalledOnce();
      } finally {
        dispose();
      }
    });
  },
);

it.each([
  { previous: "without-effects", requested: "dsp" },
  { previous: "dsp", requested: "without-effects" },
])(
  "retains $previous when a connecting source refuses $requested",
  async ({ previous, requested }) => {
    await createRoot(async (dispose) => {
      try {
        vi.mocked(playbackState).mockResolvedValue({
          ...idlePlayback,
          status: "connecting",
          policy: previous,
          reference: tracks[0]!.reference,
          total: tracks.length,
          queue: [0, 1],
        });
        const player = createPlayback(() => true);
        await player.choosePolicy(previous);
        await player.start(tracks, album, "Artist");
        const stored = interfacePreferences.getItem("phemios.audio.v1");
        vi.mocked(playbackControl).mockRejectedValueOnce(new Error("native policy refused"));
        await player.choosePolicy(requested);
        expect(playbackControl).toHaveBeenLastCalledWith("policy", requested);
        expect(player.policy()).toBe(previous);
        expect(interfacePreferences.getItem("phemios.audio.v1")).toBe(stored);
        expect(player.error()).toBe("native policy refused");
        expect(player.busy()).toBe(false);
      } finally {
        dispose();
      }
    });
  },
);

it.each([false, true])(
  "retires a policy outcome after same-owner settings reload (failed=%s)",
  async (failed) => {
    vi.stubGlobal("window", new EventTarget());
    await createRoot(async (dispose) => {
      try {
        activateInterfaceProfile("policy-reload-owner", (values) => values);
        vi.mocked(playbackState).mockResolvedValue({
          ...idlePlayback,
          status: "connecting",
          reference: tracks[0]!.reference,
          total: tracks.length,
          queue: [0, 1],
        });
        const player = createPlayback(() => true);
        await player.start(tracks, album, "Artist");
        let complete!: () => void;
        vi.mocked(playbackControl).mockImplementationOnce(
          () =>
            new Promise<void>((resolve, reject) => {
              complete = () => (failed ? reject(new Error("retired policy refusal")) : resolve());
            }),
        );
        const pending = player.choosePolicy("dsp");
        const replacement = JSON.stringify({
          volume: 0.7,
          crossfadeMs: 1500,
          repeat: "one",
          policy: failed ? "dsp" : "without-effects",
        });
        interfacePreferences.setItem("phemios.audio.v1", replacement);
        window.dispatchEvent(new Event("phemios-settings-loaded"));
        complete();
        await pending;
        expect(interfacePreferences.getItem("phemios.audio.v1")).toBe(replacement);
        expect(player.policy()).toBe(failed ? "dsp" : "without-effects");
        expect(player.error()).toBe("");
        expect(player.busy()).toBe(false);
      } finally {
        dispose();
      }
    });
  },
);

it.each(
  ["bob", undefined].flatMap((owner) =>
    ["policy", "repeat"].flatMap((command) =>
      [false, true].map((failed) => ({ owner, command, failed })),
    ),
  ),
)(
  "isolates pending $command outcome from replacement profile $owner (failed=$failed)",
  async ({ owner, command, failed }) => {
    vi.stubGlobal("window", new EventTarget());
    await createRoot(async (dispose) => {
      activateInterfaceProfile("alice", (values) => values);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: tracks[0]!.reference,
        total: tracks.length,
        queue: [0, 1],
        queue_id: 44,
      });
      const player = createPlayback(() => true);
      await player.start(tracks, album, "Artist");
      let complete!: () => void;
      vi.mocked(playbackControl).mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            complete = () =>
              failed ? reject(new Error("obsolete Alice audio command")) : resolve();
          }),
      );
      const pending =
        command === "policy" ? player.choosePolicy("dsp") : player.action("repeat", "all");
      activateInterfaceProfile(owner, (values) => values);
      const replacement = { crossfadeMs: 1500, repeat: "off", policy: "without-effects" };
      interfacePreferences.setItem("phemios.audio.v1", JSON.stringify(replacement));
      window.dispatchEvent(new Event("phemios-settings-loaded"));
      try {
        complete();
        await pending;
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!)).toEqual(replacement);
        expect(player.policy()).toBe("without-effects");
        expect(player.error()).toBe("");
        expect(player.busy()).toBe(false);
        expect(player.state().status).toBe("playing");
        const reads = vi.mocked(playbackState).mock.calls.length;
        await vi.advanceTimersByTimeAsync(1000);
        expect(vi.mocked(playbackState).mock.calls.length).toBeGreaterThan(reads);
      } finally {
        dispose();
      }
    });
  },
);

it.each(["policy", "repeat"])(
  "keeps current-profile $0 command feedback and persistence",
  async (command) => {
    vi.stubGlobal("window", new EventTarget());
    await createRoot(async (dispose) => {
      activateInterfaceProfile("current-audio-owner", (values) => values);
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: tracks[0]!.reference,
        total: tracks.length,
        queue: [0, 1],
        queue_id: 45,
      });
      const player = createPlayback(() => true);
      await player.start(tracks, album, "Artist");
      try {
        if (command === "policy") {
          vi.mocked(playbackControl).mockRejectedValueOnce(new Error("current command refusal"));
          await player.choosePolicy("dsp");
          expect(player.error()).toBe("current command refusal");
          expect(player.policy()).toBe("without-effects");
        } else {
          vi.mocked(playbackControl).mockResolvedValueOnce(undefined);
          expect(await player.action("repeat", "all")).toBe(true);
          expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!).repeat).toBe("all");
        }
        expect(player.busy()).toBe(false);
      } finally {
        dispose();
      }
    });
  },
);

it.each(
  ["volume", "crossfade"].flatMap((command) =>
    ["reset", "profile", "relogin", "round-trip"].map((change) => ({ command, change })),
  ),
)(
  "admits $command after $change without waiting for a retired setting acknowledgement",
  async ({ command, change }) => {
    vi.stubGlobal("window", new EventTarget());
    await createRoot(async (dispose) => {
      activateInterfaceProfile("previous-audio-owner", (values) => values);
      const player = createPlayback(() => true);
      let complete!: () => void;
      vi.mocked(playbackControl)
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              complete = resolve;
            }),
        )
        .mockResolvedValue(undefined);
      const choose = (value: number) =>
        command === "volume" ? player.volume(value) : player.chooseCrossfade(value);
      const oldValue = command === "volume" ? 0.1 : 1000,
        firstValue = command === "volume" ? 0.4 : 4000,
        lastValue = command === "volume" ? 0.7 : 7000;
      const old = choose(oldValue);
      try {
        expect(playbackControl).toHaveBeenCalledTimes(1);
        if (change === "reset") player.reset();
        else {
          if (change === "round-trip") activateInterfaceProfile("other-owner", (values) => values);
          activateInterfaceProfile(
            change === "profile" ? "new-audio-owner" : "previous-audio-owner",
            (values) => values,
          );
          window.dispatchEvent(new Event("phemios-settings-loaded"));
        }
        await choose(firstValue);
        expect(playbackControl).toHaveBeenCalledTimes(2);
        expect(playbackControl).toHaveBeenLastCalledWith(command, firstValue);
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!)).toMatchObject(
          command === "volume" ? { volume: firstValue } : { crossfadeMs: firstValue },
        );
        complete();
        await old;
        expect(playbackControl).toHaveBeenCalledTimes(2);
        expect(player.error()).toBe("");
        await choose(lastValue);
        expect(playbackControl).toHaveBeenCalledTimes(3);
        expect(playbackControl).toHaveBeenLastCalledWith(command, lastValue);
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!)).toMatchObject(
          command === "volume" ? { volume: lastValue } : { crossfadeMs: lastValue },
        );
      } finally {
        complete();
        await old;
        dispose();
      }
    });
  },
);

it.each(["volume", "crossfade"] as const)(
  "retains current %s coalescing when a retired worker fails during the new write",
  async (command) => {
    await createRoot(async (dispose) => {
      activateInterfaceProfile("retired-setting-owner", (values) => values);
      const player = createPlayback(() => true);
      let fail!: () => void, finish!: () => void;
      vi.mocked(playbackControl)
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, reject) => {
              fail = () => reject(new Error("retired setting"));
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValue(undefined);
      const choose = (value: number) =>
        command === "volume" ? player.volume(value) : player.chooseCrossfade(value);
      const value = (step: number) => (command === "volume" ? step / 10 : step * 1000);
      const old = choose(value(1));
      let fresh: Promise<void> | undefined;
      try {
        await choose(value(2));
        activateInterfaceProfile("current-setting-owner", (values) => values);
        fresh = choose(value(3));
        expect(playbackControl).toHaveBeenCalledTimes(2);
        await choose(value(4));
        fail();
        await old;
        expect(player.error()).toBe("");
        await choose(value(5));
        expect(playbackControl).toHaveBeenCalledTimes(2);
        finish();
        await fresh;
        expect(playbackControl).toHaveBeenCalledTimes(3);
        expect(playbackControl).toHaveBeenLastCalledWith(command, value(5));
        expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!)).toMatchObject(
          command === "volume" ? { volume: value(5) } : { crossfadeMs: value(5) },
        );
      } finally {
        fail();
        finish?.();
        await old;
        await fresh;
        dispose();
      }
    });
  },
);

it("does not restore an old volume from a state reply after mute was confirmed", async () => {
  await createRoot(async (dispose) => {
    const snapshot = {
      ...idlePlayback,
      status: "playing" as const,
      reference: "track:one",
      total: 2,
      volume: 0.5,
    };
    vi.mocked(playbackState).mockResolvedValue(snapshot);
    const player = createPlayback(() => true);
    try {
      await player.start(tracks, album, "Artist");
      let finish!: (value: unknown) => void;
      vi.mocked(playbackState).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      await vi.advanceTimersByTimeAsync(60);
      await player.toggleMute();
      expect(player.state().volume).toBe(0);
      finish({ ...snapshot, position_ms: 60 });
      await Promise.resolve();
      await Promise.resolve();
      expect(player.state().volume).toBe(0);
      expect(player.state().position_ms).toBe(60);
      await player.toggleMute();
      expect(playbackControl).toHaveBeenLastCalledWith("volume", 0.5);
      vi.mocked(playbackState).mockResolvedValue({ ...snapshot, volume: 0.6, position_ms: 120 });
      await vi.advanceTimersByTimeAsync(60);
      expect(player.state().volume).toBe(0.6);
    } finally {
      dispose();
    }
  });
});

it.each([false, true])(
  "retains both rapid mute toggles while the first reply is pending (initially muted: %s)",
  async (muted) => {
    await createRoot(async (dispose) => {
      const player = createPlayback(() => true);
      await player.volume(0.7);
      if (muted) await player.toggleMute();
      const initial = player.state().volume;
      let finish!: () => void;
      vi.mocked(playbackControl).mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      const first = player.toggleMute();
      try {
        await player.toggleMute();
        finish();
        await first;
        expect(player.state().volume).toBe(initial);
        expect(playbackControl).toHaveBeenLastCalledWith("volume", initial);
      } finally {
        finish();
        await first;
        dispose();
      }
    });
  },
);

it("discards a failed mute intent before the next explicit toggle", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    try {
      await player.volume(0.7);
      vi.mocked(playbackControl).mockRejectedValueOnce(new Error("mute refused"));
      await player.toggleMute();
      expect(player.state().volume).toBe(0.7);
      await player.toggleMute();
      expect(playbackControl).toHaveBeenLastCalledWith("volume", 0);
      expect(player.state().volume).toBe(0);
    } finally {
      dispose();
    }
  });
});

it.each(["reset", "profile"])("cannot reuse a retired mute intent after %s", async (change) => {
  await createRoot(async (dispose) => {
    activateInterfaceProfile("first-mute-owner", (values) => values);
    const player = createPlayback(() => true);
    await player.volume(0.7);
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const old = player.toggleMute();
    try {
      if (change === "reset") player.reset();
      else activateInterfaceProfile("next-mute-owner", (values) => values);
      await player.toggleMute();
      expect(playbackControl).toHaveBeenLastCalledWith("volume", 0);
      expect(player.state().volume).toBe(0);
      finish();
      await old;
      expect(player.state().volume).toBe(0);
    } finally {
      finish();
      await old;
      dispose();
    }
  });
});

it("does not restore a refused volume when unmuting", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    try {
      await player.volume(0.3);
      vi.mocked(playbackControl).mockRejectedValueOnce(new Error("volume refused"));
      await player.volume(0.9);
      expect(player.state().volume).toBe(0.3);
      await player.toggleMute();
      expect(player.state().volume).toBe(0);
      await player.toggleMute();
      expect(playbackControl).toHaveBeenLastCalledWith("volume", 0.3);
      expect(player.state().volume).toBe(0.3);
    } finally {
      dispose();
    }
  });
});

it("waits for an explicit volume choice before applying startup gain", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    await player.volume(0.4);
    let nativeVolume = 0.4;
    let releaseConfiguration!: () => void, releaseVolume!: () => void;
    let firstVolume = true;
    vi.mocked(playbackControl).mockImplementation((command, value) => {
      if (command === "crossfade")
        return new Promise<void>((resolve) => {
          releaseConfiguration = resolve;
        });
      if (command === "volume") {
        nativeVolume = value as number;
        if (value === 0.2 && firstVolume) {
          firstVolume = false;
          return new Promise<void>((resolve) => {
            releaseVolume = resolve;
          });
        }
      }
      return Promise.resolve();
    });
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      volume: nativeVolume,
    }));
    const starting = player.start(tracks, album, "Artist");
    const choosing = player.volume(0.2);
    try {
      await vi.waitFor(() => expect(releaseConfiguration).toBeTypeOf("function"));
      releaseConfiguration();
      await vi.advanceTimersByTimeAsync(1);
      expect(playbackStart).not.toHaveBeenCalled();
      releaseVolume();
      await choosing;
      await starting;
      expect(nativeVolume).toBe(0.2);
      expect(player.state().volume).toBe(0.2);
    } finally {
      releaseConfiguration();
      releaseVolume();
      await choosing;
      await starting;
      dispose();
    }
  });
});

it("rechecks a newer mute after a delayed startup gain finishes", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    await player.volume(0.4);
    let nativeVolume = 0.4,
      first = true;
    let release!: () => void;
    vi.mocked(playbackControl).mockImplementation((command, value) => {
      if (command === "volume") {
        if (first) {
          first = false;
          return new Promise<void>((resolve) => {
            release = () => {
              nativeVolume = value as number;
              resolve();
            };
          });
        }
        nativeVolume = value as number;
      }
      return Promise.resolve();
    });
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      volume: nativeVolume,
    }));
    const starting = player.start(tracks, album, "Artist");
    try {
      await vi.waitFor(() => expect(release).toBeTypeOf("function"));
      await player.toggleMute();
      expect(nativeVolume).toBe(0);
      release();
      await starting;
      expect(nativeVolume).toBe(0);
      expect(player.state().volume).toBe(0);
    } finally {
      release();
      await starting;
      dispose();
    }
  });
});

it("preserves a pending crossfade choice when starting another selection", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    await player.choosePolicy("dsp");
    await player.chooseCrossfade(0);
    let nativeFade = 0,
      pending = true;
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementation((command, value) => {
      if (command === "crossfade") {
        nativeFade = value as number;
        if (pending) {
          pending = false;
          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        }
      }
      return Promise.resolve();
    });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    const choosing = player.chooseCrossfade(3000);
    const starting = player.start(tracks, album, "Artist");
    try {
      await vi.advanceTimersByTimeAsync(1);
      expect(playbackStart).not.toHaveBeenCalled();
      finish();
      await choosing;
      await starting;
      expect(nativeFade).toBe(3000);
      expect(player.crossfade()).toBe(3000);
    } finally {
      finish();
      await choosing;
      await starting;
      dispose();
    }
  });
});

it("allows a replacement start while a retired startup waits for a crossfade reply", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    await player.choosePolicy("dsp");
    let finish!: () => void,
      first = true;
    vi.mocked(playbackControl).mockImplementation((command) => {
      if (command === "crossfade" && first) {
        first = false;
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      }
      return Promise.resolve();
    });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    const oldChoice = player.chooseCrossfade(3000);
    const oldStart = player.start(tracks, album, "Artist");
    try {
      player.reset();
      await player.chooseCrossfade(5000);
      await player.start(tracks, album, "Artist");
      expect(playbackStart).toHaveBeenCalledTimes(1);
      finish();
      await oldChoice;
      await oldStart;
      expect(playbackStart).toHaveBeenCalledTimes(1);
      expect(player.crossfade()).toBe(5000);
      expect(player.error()).toBe("");
    } finally {
      finish();
      await oldChoice;
      await oldStart;
      dispose();
    }
  });
});

it.each(["volume", "crossfade"] as const)(
  "does not publish an obsolete %s failure over its successful queued replacement",
  async (command) => {
    await createRoot(async (dispose) => {
      const player = createPlayback(() => true);
      if (command === "crossfade") await player.choosePolicy("dsp");
      const choose = (value: number) =>
        command === "volume" ? player.volume(value) : player.chooseCrossfade(value);
      let reject!: (error: Error) => void;
      vi.mocked(playbackControl)
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, fail) => {
              reject = fail;
            }),
        )
        .mockResolvedValue(undefined);
      const firstValue = command === "volume" ? 0.2 : 1000;
      const latestValue = command === "volume" ? 0.7 : 5000;
      const first = choose(firstValue);
      try {
        await choose(latestValue);
        reject(new Error("superseded setting failed"));
        await first;
        expect(playbackControl).toHaveBeenLastCalledWith(command, latestValue);
        expect(command === "volume" ? player.state().volume : player.crossfade()).toBe(latestValue);
        expect(player.error()).toBe("");
      } finally {
        reject(new Error("cleanup"));
        await first;
        dispose();
      }
    });
  },
);

it.each(["volume", "crossfade"] as const)(
  "retains the final %s failure when both queued choices are refused",
  async (command) => {
    await createRoot(async (dispose) => {
      const player = createPlayback(() => true);
      if (command === "crossfade") await player.choosePolicy("dsp");
      const choose = (value: number) =>
        command === "volume" ? player.volume(value) : player.chooseCrossfade(value);
      const initial = command === "volume" ? player.state().volume : player.crossfade();
      let reject!: (error: Error) => void;
      vi.mocked(playbackControl)
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, fail) => {
              reject = fail;
            }),
        )
        .mockRejectedValue(new Error("latest setting failed"));
      const first = choose(command === "volume" ? 0.2 : 1000);
      try {
        await choose(command === "volume" ? 0.7 : 5000);
        reject(new Error("superseded setting failed"));
        await first;
        expect(player.error()).toBe("latest setting failed");
        expect(command === "volume" ? player.state().volume : player.crossfade()).toBe(initial);
      } finally {
        reject(new Error("cleanup"));
        await first;
        dispose();
      }
    });
  },
);

it("keeps the applied crossfade visible when saving it fails", async () => {
  await createRoot(async (dispose) => {
    let refuseSave = false,
      nativeFade = 0;
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refuseSave) throw new Error("preference storage full");
        values.set(key, value);
      },
    });
    const player = createPlayback(() => true);
    await player.choosePolicy("dsp");
    vi.mocked(playbackControl).mockImplementation(async (command, value) => {
      if (command === "crossfade") nativeFade = value as number;
    });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
    });
    try {
      refuseSave = true;
      await player.chooseCrossfade(3000);
      expect(nativeFade).toBe(3000);
      expect(player.error()).toBe("preference storage full");
      expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!).crossfadeMs).toBe(0);
      expect(player.crossfade()).toBe(3000);
      await player.start(tracks, album, "Artist");
      expect(nativeFade).toBe(3000);
      refuseSave = false;
      vi.mocked(playbackControl).mockRejectedValueOnce(new Error("new fade refused"));
      await player.chooseCrossfade(5000);
      expect(player.crossfade()).toBe(3000);
      expect(nativeFade).toBe(3000);
      expect(player.error()).toBe("new fade refused");
      player.reset();
      expect(player.crossfade()).toBe(0);
      await player.start(tracks, album, "Artist");
      expect(nativeFade).toBe(0);
    } finally {
      dispose();
    }
  });
});

it("retains an accepted repeat mode across starts when saving it fails", async () => {
  await createRoot(async (dispose) => {
    let refuseSave = false;
    let repeat = "off";
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refuseSave) throw new Error("preference storage full");
        values.set(key, value);
      },
    });
    vi.mocked(playbackControl).mockImplementation(async (command, value) => {
      if (command === "repeat") repeat = value as string;
    });
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      total: 2,
      repeat,
    }));
    const player = createPlayback(() => true);
    try {
      await player.start(tracks, album, "Artist");
      refuseSave = true;
      await player.action("repeat", "all");
      expect(player.state().repeat).toBe("all");
      expect(player.error()).toBe("preference storage full");
      await player.start(tracks, album, "Artist");
      expect(repeat).toBe("all");
      expect(player.state().repeat).toBe("all");
      player.reset();
      await player.start(tracks, album, "Artist");
      expect(repeat).toBe("off");
    } finally {
      dispose();
    }
  });
});

it.each(["@hqplayer", "local-output"])(
  "retires coalesced seeks before replacing the same track on %s",
  async (output) => {
    await createRoot(async (dispose) => {
      const initial = {
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        duration_ms: 5000,
        total: 2,
        index: 0,
        queue_id: output === "@hqplayer" ? 0 : 1,
        device: output,
        policy: output === "@hqplayer" ? "hqplayer" : "without-effects",
      };
      vi.mocked(playbackState).mockResolvedValue(initial);
      vi.mocked(playbackControl).mockResolvedValue(null);
      vi.mocked(playbackStart).mockResolvedValue(undefined);
      const player = createPlayback(() => true);
      await player.chooseOutput(output);
      await player.start(tracks, album, "Fixture");
      let finishSeek!: (reply: unknown) => void;
      let dispatched = 0;
      vi.mocked(playbackControl).mockImplementation(async (command) => {
        if (command !== "seek") return null;
        if (dispatched++ > 0) return { seek_id: 2 };
        return new Promise((resolve) => {
          finishSeek = resolve;
        });
      });
      const firstSeek = player.seek(1000);
      await player.seek(3000);
      let finishSnapshot!: (reply: unknown) => void;
      vi.mocked(playbackState).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishSnapshot = resolve;
          }),
      );
      const restarting = player.start(tracks, album, "Fixture");
      try {
        await vi.waitFor(() => expect(finishSnapshot).toBeTypeOf("function"));
        expect(playbackStart).toHaveBeenCalledTimes(2);
        // The new queue is already accepted; its first metadata reply is delayed.
        finishSeek({ seek_id: 1 });
        await firstSeek;
        const seeks = vi
          .mocked(playbackControl)
          .mock.calls.filter(([command]) => command === "seek");
        expect(seeks).toEqual([["seek", 1000]]);
        expect(player.seeking()).toBe(false);
      } finally {
        finishSeek?.({ seek_id: 1 });
        await firstSeek;
        finishSnapshot?.({ ...initial, queue_id: output === "@hqplayer" ? 0 : 2 });
        await restarting;
        dispose();
      }
    });
  },
);

it("keeps a replacement HQPlayer seek owned when the previous run rejects its seek late", async () => {
  await createRoot(async (dispose) => {
    const current = {
      ...idlePlayback,
      status: "playing",
      reference: "track:one",
      duration_ms: 5000,
      total: 2,
      device: "@hqplayer",
      policy: "hqplayer",
    };
    vi.mocked(playbackState).mockResolvedValue(current);
    vi.mocked(playbackControl).mockResolvedValue(null);
    const player = createPlayback(() => true);
    await player.chooseOutput("@hqplayer");
    await player.start(tracks, album, "Fixture");
    let failOld!: (error: Error) => void;
    let first = true;
    vi.mocked(playbackControl).mockImplementation(async (command) => {
      if (command !== "seek") return null;
      if (!first) return { seek_id: 2 };
      first = false;
      return new Promise((_, reject) => {
        failOld = reject;
      });
    });
    const previous = player.seek(1000);
    try {
      await player.start(tracks, album, "Fixture");
      await player.seek(2000);
      failOld(new Error("retired seek failure"));
      await previous;
      expect(vi.mocked(playbackControl).mock.calls.filter(([action]) => action === "seek")).toEqual(
        [
          ["seek", 1000],
          ["seek", 2000],
        ],
      );
      expect(player.error()).toBe("");
      expect(player.seeking()).toBe(true);
      expect(player.seekPosition()).toBe(2000);
      vi.mocked(playbackState).mockResolvedValue({ ...current, position_ms: 2000, seek_id: 2 });
      await vi.advanceTimersByTimeAsync(250);
      expect(player.seeking()).toBe(false);
      expect(player.seekPosition()).toBe(2000);
    } finally {
      failOld?.(new Error("retired seek failure"));
      await previous;
      dispose();
    }
  });
});

it("cancels output discovery and ignores the old reply without ending its successor", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    let finish!: (value: unknown) => void;
    vi.mocked(playbackOutputs)
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            finish = done;
          }),
      )
      .mockResolvedValueOnce([{ id: "new", name: "New", default: true }]);
    const old = player.discover();
    player.cancelDiscovery();
    expect(player.discovering()).toBe(false);
    const fresh = player.discover();
    await Promise.resolve();
    finish([{ id: "old", name: "Old", default: true }]);
    await old;
    expect(player.discovering()).toBe(true);
    expect(player.outputs()[0]?.id).toBe("new");
    await vi.advanceTimersByTimeAsync(1000);
    await fresh;
    expect(player.discovering()).toBe(false);
    dispose();
  });
});

it("replaces a pre-connection device inventory with the confirmed HQPlayer inventory", async () => {
  await createRoot(async (dispose) => {
    let finish!: (value: unknown) => void;
    const player = createPlayback(() => true);
    vi.mocked(playbackOutputs)
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce([{ id: "@hqplayer", name: "HQPlayer", default: false }]);
    const old = player.discover();
    try {
      const connected = player.discover(true);
      await vi.advanceTimersByTimeAsync(1000);
      await connected;
      finish([{ id: "system", name: "System", default: true }]);
      await old;
      expect(player.outputs().map((row) => row.id)).toEqual(["@hqplayer"]);
      expect(playbackControl).not.toHaveBeenCalled();
      expect(playbackStart).not.toHaveBeenCalled();
    } finally {
      finish([]);
      await old;
      dispose();
    }
  });
});

it("can restore Sans DSP while disconnected without opening a native output", async () => {
  await createRoot(async (dispose) => {
    try {
      const player = createPlayback(() => false);
      await player.choosePolicy("dsp");
      expect(player.policy()).toBe("dsp");
      await player.choosePolicy("without-effects");
      expect(player.policy()).toBe("without-effects");
      expect(playbackControl).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("routes mode selection to the real HQPlayer output and can leave it for album DSP", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    try {
      vi.mocked(playbackOutputs).mockResolvedValue([
        { id: "@hqplayer", name: "HQPlayer", default: false },
      ]);
      const discovery = player.discover();
      await vi.advanceTimersByTimeAsync(1000);
      await discovery;
      await player.chooseMode("hqplayer");
      expect(player.device()).toBe("@hqplayer");
      expect(player.policy()).toBe("without-effects");
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        device: "@hqplayer",
      });
      await player.start(tracks, album, "Fixture");
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback });
      vi.mocked(playbackControl).mockClear();
      await player.chooseMode("dsp");
      expect(player.device()).toBe("");
      expect(player.policy()).toBe("dsp");
      expect(playbackControl).toHaveBeenCalledWith("stop", "");
      expect(playbackControl).not.toHaveBeenCalledWith("policy", "hqplayer");
      await player.start(tracks, album, "Fixture");
      expect(playbackStart).toHaveBeenLastCalledWith(["track:one", "track:two"], "", 0, "dsp");
    } finally {
      dispose();
    }
  });
});
it("keeps the HQPlayer mode when output retirement fails", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    try {
      await player.chooseOutput("@hqplayer");
      vi.mocked(playbackState).mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        total: 2,
        device: "@hqplayer",
      });
      await player.start(tracks, album, "Fixture");
      vi.mocked(playbackControl).mockRejectedValueOnce(Error("Retirement refused"));
      await player.chooseMode("dsp");
      expect(player.device()).toBe("@hqplayer");
      expect(player.policy()).toBe("without-effects");
      expect(player.error()).toBe("Retirement refused");
    } finally {
      dispose();
    }
  });
});
it("does not select a disconnected HQPlayer output", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    try {
      await player.chooseMode("hqplayer");
      expect(player.device()).toBe("");
      expect(player.error()).not.toBe("");
      expect(playbackControl).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("keeps DSP mode selected while the real preference synchronizer restores playback listeners", async () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", { documentElement: { style: { setProperty: vi.fn() }, lang: "fr" } });
  let dispose!: () => void;
  let p!: ReturnType<typeof createPlayback>;
  createRoot((end) => {
    dispose = end;
    p = createPlayback(() => false);
    createSavedSettings(
      () => undefined,
      () => "server",
    );
  });
  try {
    await Promise.resolve();
    const identity = interfaceProfileIdentity();
    for (const policy of ["dsp", "without-effects", "dsp"] as const) {
      await p.chooseMode(policy);
      expect(p.policy()).toBe(policy);
      expect(JSON.parse(interfacePreferences.getItem("phemios.audio.v1")!).policy).toBe(policy);
      expect(interfaceProfileIdentity()).toBe(identity);
    }
    expect(playbackControl).not.toHaveBeenCalled();
    expect(requestAede).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("preserves DSP selected during account hydration without restarting the read or losing its pending save", async () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", { documentElement: { style: { setProperty: vi.fn() }, lang: "fr" } });
  const owner = {
    server: "http://127.0.0.1:3412",
    nativeSession: "fixture-session",
    account: { id: "fixture-owner", username: "fixture-owner", role: "user" as const },
  };
  let finish!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "GET")
      return new Promise((resolve) => {
        finish = resolve;
      });
    return {};
  });
  let dispose!: () => void;
  let p!: ReturnType<typeof createPlayback>;
  let settings!: ReturnType<typeof createSavedSettings>;
  createRoot((end) => {
    dispose = end;
    p = createPlayback(() => false);
    settings = createSavedSettings(
      () => owner,
      () => "server",
    );
  });
  try {
    for (let step = 0; step < 12; step++) await Promise.resolve();
    expect(finish).toBeTypeOf("function");
    const identity = interfaceProfileIdentity();
    await p.chooseMode("dsp");
    expect(p.policy()).toBe("dsp");
    finish({
      values: {
        "phemios.audio.v1": {
          volume: 0.5,
          crossfadeMs: 0,
          repeat: "off",
          policy: "without-effects",
        },
      },
    });
    for (let step = 0; step < 12; step++) await Promise.resolve();
    await settings.flush();
    expect(p.policy()).toBe("dsp");
    expect(settings.ready()).toBe(true);
    expect(interfaceProfileIdentity()).toBe(identity);
    expect(
      vi.mocked(requestAede).mock.calls.filter((call) => call[0] === "/api/v1/status"),
    ).toHaveLength(1);
    expect(
      vi
        .mocked(requestAede)
        .mock.calls.filter((call) => call[2] === "GET" && call[0] === "/api/me/v1/preferences"),
    ).toHaveLength(1);
    const writes = vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.[3]).toEqual({
      values: { "phemios.audio.v1": expect.objectContaining({ policy: "dsp" }) },
    });
    expect(writes[0]?.[4]).toBe("server");
    expect(writes[0]?.[5]).toBe(owner);
  } finally {
    dispose();
  }
});

it("starts a clicked occurrence inside a narrowed disc and refuses a missing start reference", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
    );
    const value = {
      items: tracks.map((track, index) => ({
        reference: track.reference,
        title: track.title,
        release: album.reference,
        number: index + 1,
        album_total: 4,
      })),
    };
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      total: 2,
      index: 1,
      queue: [0, 1],
      reference: "track:two",
    });
    await player.readSelection(async () => value, "server", "track:two");
    expect(playbackStart).toHaveBeenCalledWith(
      ["track:one", "track:two"],
      "",
      1,
      "without-effects",
    );
    vi.mocked(playbackStart).mockClear();
    await expect(
      player.readSelection(async () => value, "server", "track:missing"),
    ).rejects.toThrow(t("La piste demandée n’est plus dans cette sélection."));
    expect(playbackStart).not.toHaveBeenCalled();
    dispose();
  });
});

it.each([
  { changed: false, preferred: true },
  { changed: true, preferred: true },
  { changed: true, preferred: false },
  { changed: true, preferred: false, omitted: true },
])(
  "resolves edition and exclusions before resuming a paused album (changed=$changed, preferred=$preferred, omitted=$omitted)",
  async ({ changed, preferred, omitted }) => {
    await createRoot(async (dispose) => {
      const edition = { ...album, reference: "release:preferred" };
      const owner = {
        server: "https://example.invalid",
        account: { id: "alice-preferred", username: "alice", role: "user" },
      };
      const current = {
        ...idlePlayback,
        reference: "track:two",
        index: 1,
        total: 2,
        position_ms: 2345,
      };
      vi.mocked(playbackState)
        .mockResolvedValueOnce({ ...current, status: "playing" })
        .mockResolvedValueOnce({ ...current, status: "paused" })
        .mockResolvedValue({ ...current, status: "playing" });
      vi.mocked(requestAede).mockImplementation(async (path, query) =>
        path === "/api/v1/status"
          ? { capabilities: ["album_track_visibility", "preferred_album_editions"] }
          : {
              items:
                changed && query?.preferred === "true"
                  ? [
                      {
                        reference: "track:preferred",
                        title: "Preferred",
                        release: edition.reference,
                        number: 1,
                        album_total: 1,
                      },
                    ]
                  : (omitted && !query?.track ? tracks.slice(0, 1) : tracks).map((track, i) => ({
                      reference: track.reference,
                      title: track.title,
                      release: album.reference,
                      number: i + 1,
                      album_total: 2,
                    })),
            },
      );
      const player = createPlayback(
        () => true,
        () => ({ albums: [album, edition], artists: [] }),
        () => {},
        () => owner,
      );
      await player.start(tracks, album, "Artist", 1);
      await player.action("pause");
      await player.startReference(album.reference, undefined, preferred);
      expect(player.error()).toBe("");
      if (changed && preferred) {
        expect(playbackStart).toHaveBeenLastCalledWith(
          ["track:preferred"],
          "",
          0,
          "without-effects",
        );
        expect(playbackStart).toHaveBeenCalledTimes(2);
      } else if (omitted) {
        expect(playbackStart).toHaveBeenLastCalledWith(
          [tracks[0]!.reference],
          "",
          0,
          "without-effects",
        );
        expect(playbackStart).toHaveBeenCalledTimes(2);
      } else {
        expect(playbackControl).toHaveBeenLastCalledWith("resume", null);
        expect(playbackStart).toHaveBeenCalledOnce();
      }
      dispose();
    });
  },
);

it.each([
  { order: [0, 1], index: 1 },
  { order: [1, 0], index: 0 },
])(
  "steps through the restored queue order before native playback starts: $order",
  async ({ order, index }) => {
    vi.stubGlobal("window", new EventTarget());
    const owner = {
      server: "http://music.example",
      account: { id: "owner", username: "owner", role: "user" as const },
    };
    let stopFirst!: () => void;
    const first = createRoot((dispose) => {
      stopFirst = dispose;
      return createPlayback(
        () => true,
        undefined,
        () => {},
        () => owner,
      );
    });
    vi.mocked(playbackState).mockResolvedValueOnce({
      ...idlePlayback,
      status: "playing",
      reference: tracks[index]!.reference,
      index,
      total: 2,
      queue: order,
      position_ms: 1200,
      duration_ms: 5000,
    });
    await first.start(tracks, album, "Artist", index);
    window.dispatchEvent(new Event("pagehide"));
    stopFirst();
    let stopSecond!: () => void;
    const second = createRoot((dispose) => {
      stopSecond = dispose;
      return createPlayback(
        () => true,
        undefined,
        () => {},
        () => owner,
      );
    });
    try {
      expect(second.state().status).toBe("idle");
      expect(second.state().queue).toEqual(order);
      expect(second.state().index).toBe(index);
      expect(second.canStep(-1)).toBe(true);
      vi.mocked(playbackStart).mockClear();
      vi.mocked(playbackControl).mockClear();
      await second.action("previous");
      expect(second.state().status).toBe("idle");
      expect(second.state().index).toBe(order[0]);
      expect(second.current()?.reference).toBe(tracks[order[0]!]!.reference);
      expect(second.state().position_ms).toBe(0);
      expect(second.state().duration_ms).toBe(tracks[order[0]!]!.duration_ms);
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackControl).not.toHaveBeenCalled();
      await second.action("next");
      expect(second.state().index).toBe(index);
      expect(second.state().status).toBe("idle");
      expect(playbackStart).not.toHaveBeenCalled();
      expect(playbackControl).not.toHaveBeenCalledWith("previous", null);
    } finally {
      stopSecond();
    }
  },
);

it("hands a saved mixed collection to the mixed adapter without sending a radio to the native player", async () => {
  await createRoot(async (dispose) => {
    const deferSelection = vi.fn(async () => {});
    const player = createPlayback(
      () => true,
      () => ({ albums: [], artists: [] }),
      () => {},
      undefined,
      undefined,
      { native: () => true, allowed: () => true, deferSelection },
    );
    const station = {
      uuid: "12345678-1234-4234-8234-123456789abc",
      name: "Example",
      country: "France",
      tags: "rock",
      codec: "MP3",
      bitrate: 128,
    };
    await player.readSelection(
      async () => ({
        items: [{ reference: `radio:@phemios/local/${station.uuid}`, radio: station }],
      }),
      "local",
    );
    expect(deferSelection).toHaveBeenCalledOnce();
    expect(playbackStart).not.toHaveBeenCalled();
    expect(player.busy()).toBe(false);
    dispose();
  });
});

it("keeps mute from browser media through paused native polls and applies it before resuming PCM", async () => {
  await createRoot(async (dispose) => {
    const player = createPlayback(() => true);
    let nativeVolume = 0.5;
    let nativeStatus = "playing";
    vi.mocked(playbackControl).mockImplementation(async (command, value) => {
      if (command === "volume") nativeVolume = value as number;
      if (command === "pause") nativeStatus = "paused";
      if (command === "resume") {
        if (nativeVolume !== 0) throw Error("PCM resumed audibly");
        nativeStatus = "playing";
      }
    });
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status: nativeStatus,
      reference: "track:one",
      total: 2,
      volume: nativeVolume,
    }));
    try {
      await player.start(tracks, album, "Artist");
      expect(await player.action("pause")).toBe(true);
      player.rememberVolume(0);
      await vi.advanceTimersByTimeAsync(250);
      expect(await player.settledVolume()).toBe(0);
      expect(await player.action("resume")).toBe(true);
      expect(nativeVolume).toBe(0);
      await player.toggleMute();
      expect(nativeVolume).toBe(0.5);
    } finally {
      dispose();
    }
  });
});

it("hands DoP silence to browser playback and restores shared gain on unmute", async () => {
  await createRoot(async (dispose) => {
    vi.mocked(getRuntimeInfo).mockResolvedValue({
      native: true,
      bridgeVersion: 1,
      name: "Fixture",
      version: "0",
      capabilities: ["native_dsd_dop"],
    });
    vi.mocked(playbackOutputs).mockResolvedValue([]);
    const player = createPlayback(() => true, undefined, undefined, undefined, undefined, {
      native: () => true,
      allowed: () => true,
    });
    let muted = false;
    vi.mocked(playbackControl).mockImplementation(async (command, value) => {
      if (command === "mute") muted = value as boolean;
    });
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      dop_muted: muted,
    }));
    try {
      await player.choosePolicy("dop");
      await player.toggleMute();
      expect(muted).toBe(true);
      expect(player.muted()).toBe(true);
      expect(await player.settledVolume()).toBe(0);
      await player.toggleMute();
      expect(muted).toBe(false);
      expect(player.muted()).toBe(false);
      expect(await player.settledVolume()).toBe(0.5);
    } finally {
      dispose();
    }
  });
});

it.each(["natural", "stop", "skip", "replace account", "single track"] as const)(
  "handles the album video continuation at %s playback",
  async (ending) => {
    await createRoot(async (dispose) => {
      const owner: AccountSession = {
        nativeSession: "album-video-owner",
        server: "http://127.0.0.1:3180",
        account: { id: "owner", username: "owner", role: "user" },
      };
      let account = owner;
      const queued = { ...idlePlayback, total: 2, queue: [0, 1], queue_id: 7 };
      const last = { ...queued, reference: "track:two", index: 1, status: "playing" };
      const ended = { ...last, status: "ended" };
      const player = createPlayback(
        () => true,
        () => ({ albums: [album], artists: [] }),
        undefined,
        () => account,
      );
      vi.mocked(requestAede).mockImplementation(async (path) =>
        path === "/api/v1/status"
          ? { capabilities: [] }
          : {
              items: tracks.map((track, index) => ({
                ...track,
                release: album.reference,
                number: index + 1,
                album_total: 2,
              })),
            },
      );
      vi.mocked(playbackStart).mockResolvedValue(last);
      vi.mocked(playbackState).mockResolvedValue(ended);
      try {
        await player.startReference(ending === "single track" ? "track:one" : album.reference);
        expect(player.state().status).toBe("playing");
        expect(player.albumVideoContinuation()).toBeUndefined();
        if (ending === "stop" || ending === "skip") {
          vi.mocked(playbackControl).mockResolvedValue(
            ending === "stop" ? { ...ended, status: "idle" } : ended,
          );
          await player.action(ending === "stop" ? "stop" : "next");
        } else {
          if (ending === "replace account") account = { ...owner };
          await vi.advanceTimersByTimeAsync(3_000);
        }
        if (ending === "natural") {
          expect(player.albumVideoContinuation()).toMatchObject({
            reference: album.reference,
            queueId: 7,
          });
          const continuation = player.albumVideoContinuation();
          let settle!: (value: unknown) => void;
          vi.mocked(playbackControl).mockReturnValueOnce(
            new Promise((resolve) => {
              settle = resolve;
            }),
          );
          const change = player.action("repeat", "all");
          try {
            expect(player.busy()).toBe(true);
            expect(player.albumVideoContinuation()).toBe(continuation);
          } finally {
            settle({ ...ended, repeat: "all" });
            await change;
          }
          expect(player.albumVideoContinuation()).toBe(continuation);
          player.dismissAlbumVideos(6);
          expect(player.albumVideoContinuation()).toBeDefined();
          player.dismissAlbumVideos(7);
        }
        expect(player.albumVideoContinuation()).toBeUndefined();
      } finally {
        dispose();
      }
    });
  },
);
