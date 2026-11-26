import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { capturePlaybackBookmark, playbackBookmarkStore } from "./playback-bookmark";
import { accountPreferenceOwner } from "./account-preferences";
import { idlePlayback } from "./playback-state";
import {
  playbackStart,
  playbackState,
  playbackControl,
  playbackOutputs,
  getRuntimeInfo,
  requestAede,
} from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({
  getRuntimeInfo: vi.fn(),
  playbackStart: vi.fn(),
  playbackState: vi.fn(),
  playbackControl: vi.fn(),
  playbackOutputs: vi.fn(),
  playbackAppend: vi.fn(),
  requestAede: vi.fn(),
}));
const session: AccountSession = {
  server: "http://127.0.0.1:3422",
  account: { id: "listener", username: "listener", role: "user" },
};
const rows = [1, 2].map((n) => ({
  reference: `track:${n}`,
  title: `Title ${n}`,
  artist: "Artist",
  album: null,
  number: n,
  albumTotal: 2,
}));
const active = {
  ...idlePlayback,
  status: "playing" as const,
  reference: "track:2",
  index: 1,
  total: 2,
  queue: [1, 0],
  position_ms: 12345,
  duration_ms: 90000,
  queue_id: 5,
};
let dispose = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  const values = new Map<string, string>();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  const owner = JSON.stringify([accountPreferenceOwner(session, "server"), ""]);
  playbackBookmarkStore(localStorage, owner).write(
    capturePlaybackBookmark(owner, rows, [1, 0], active)!,
  );
  vi.mocked(playbackControl).mockResolvedValue(idlePlayback);
  vi.mocked(playbackState).mockResolvedValue(active);
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: ["native_playback_resume"],
  });
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function setup(allowLocal = false, beforeOutput?: (current: () => boolean) => Promise<void>) {
  return createRoot((cleanup) => {
    dispose = cleanup;
    return createPlayback(
      () => true,
      () => ({ albums: [], artists: [] }),
      () => {},
      (reference) => (!allowLocal && reference.includes("@phemios/local/") ? undefined : session),
      undefined,
      { native: () => false, allowed: () => true, ...(beforeOutput ? { beforeOutput } : {}) },
    );
  });
}
it("restores the complete queue silently and sends the retained offset on the first start", async () => {
  const player = setup();
  expect(player.queue().map((row) => row.reference)).toEqual(["track:2", "track:1"]);
  expect(player.state().position_ms).toBe(12345);
  expect(player.current()?.reference).toBe("track:2");
  expect(playbackStart).not.toHaveBeenCalled();
  expect(playbackState).not.toHaveBeenCalled();
  await player.togglePlayback();
  expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
    ["track:1", "track:2"],
    "",
    1,
    "without-effects",
    { positionMs: 12345, order: [1, 0], shuffled: false },
  );
});
it("respects queue edits after restoration rather than reopening the old saved order", async () => {
  const player = setup();
  await player.action("queue", { queue_id: 0, order: [0, 1] });
  await player.togglePlayback();
  expect(playbackStart).toHaveBeenCalledWith(["track:1", "track:2"], "", 1, "without-effects", {
    positionMs: 12345,
    order: [0, 1],
    shuffled: false,
  });
});
it("does not silently restart at zero with an older native host", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: [],
  });
  const player = setup();
  await player.togglePlayback();
  expect(playbackStart).not.toHaveBeenCalled();
  expect(player.state().position_ms).toBe(12345);
  expect(player.error()).toContain("Mettez à jour");
});

it("preserves the saved cursor when removing a different restored occurrence", async () => {
  const player = setup();
  expect(await player.removeOccurrence(0)).toBe(true);
  expect(player.state().position_ms).toBe(12345);
  expect(player.current()?.reference).toBe("track:2");
  vi.mocked(playbackState).mockResolvedValue({ ...active, total: 1, index: 0, queue: [0] });
  await player.togglePlayback();
  expect(playbackStart).toHaveBeenCalledWith(["track:2"], "", 0, "without-effects", {
    positionMs: 12345,
    order: [0],
    shuffled: false,
  });
});

it("starts a historical track at its consumed position without playing its album prefix", async () => {
  const player = setup();
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["album_track_visibility"] }
      : {
          items: [
            { reference: "track:2", release: null, title: "Title 2", number: 1, album_total: 1 },
          ],
        },
  );
  vi.mocked(playbackState).mockResolvedValue({
    ...active,
    total: 1,
    index: 0,
    queue: [0],
    position_ms: 45000,
  });
  await player.startReference("track:2", 45000);
  expect(playbackStart).toHaveBeenCalledExactlyOnceWith(["track:2"], "", 0, "without-effects", {
    positionMs: 45000,
    order: [0],
    shuffled: false,
  });
});
it("refuses a historical offset on an old native host without starting from zero", async () => {
  const player = setup();
  vi.mocked(requestAede).mockResolvedValue({
    items: [{ reference: "track:2", release: null, title: "Title 2", number: 1, album_total: 1 }],
  });
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: [],
  });
  await player.startReference("track:2", 45000);
  expect(playbackStart).not.toHaveBeenCalled();
  expect(player.error()).not.toBe("");
});

it("prepares a restored neighbour without audio and starts that exact queue cursor only on Play", async () => {
  const player = setup();
  await player.action("next");
  expect(player.current()?.reference).toBe("track:1");
  expect(player.state().status).toBe("idle");
  expect(player.state().position_ms).toBe(0);
  expect(playbackStart).not.toHaveBeenCalled();
  expect(playbackControl).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("pagehide"));
  dispose();
  const restored = setup();
  expect(restored.current()?.reference).toBe("track:1");
  expect(restored.state().position_ms).toBe(0);
  await restored.togglePlayback();
  expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
    ["track:1", "track:2"],
    "",
    0,
    "without-effects",
    { positionMs: 0, order: [1, 0], shuffled: false },
  );
});

it("navigates a restored queue silently after its selected output disappears", async () => {
  const player = setup();
  const discover = async () => {
    const pending = player.discover();
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
  };
  vi.mocked(playbackOutputs).mockResolvedValueOnce([
    { id: "fixture-dac", name: "Fixture DAC", default: false },
  ]);
  await discover();
  await player.chooseOutput("fixture-dac");
  vi.mocked(playbackOutputs).mockResolvedValueOnce([]);
  await discover();

  expect(player.outputUnavailable()).toBe(true);
  expect(player.canTogglePlayback()).toBe(false);
  expect(player.canStep(1)).toBe(true);
  await player.action("next");
  expect(player.current()?.reference).toBe("track:1");
  expect(player.seekPosition()).toBe(0);
  expect(player.canStep(-1)).toBe(true);
  await player.action("previous");
  expect(player.current()?.reference).toBe("track:2");
  expect(player.seekPosition()).toBe(12345);
  expect(playbackStart).not.toHaveBeenCalled();
  expect(playbackControl).not.toHaveBeenCalled();
});

it("keeps only the restored occurrence's offset while browsing silently until another listening starts", async () => {
  const player = setup();
  for (let round = 0; round < 2; round++) {
    await player.action("next");
    expect(player.current()?.reference).toBe("track:1");
    expect(player.seekPosition()).toBe(0);
    expect(player.state().position_ms).toBe(0);
    await player.action("previous");
    expect(player.current()?.reference).toBe("track:2");
    expect(player.seekPosition()).toBe(12345);
    expect(player.state().duration_ms).toBe(90000);
  }
  expect(playbackStart).not.toHaveBeenCalled();
  expect(playbackControl).not.toHaveBeenCalled();
  await player.action("next");
  vi.mocked(playbackState).mockResolvedValue({
    ...active,
    reference: "track:1",
    index: 0,
    position_ms: 0,
  });
  await player.togglePlayback();
  expect(playbackStart).toHaveBeenCalledExactlyOnceWith(
    ["track:1", "track:2"],
    "",
    0,
    "without-effects",
    {
      positionMs: 0,
      order: [1, 0],
      shuffled: false,
    },
  );
  vi.mocked(playbackState).mockResolvedValue({
    ...idlePlayback,
    total: 2,
    index: 0,
    queue: [1, 0],
  });
  await player.action("stop");
  await player.action("previous");
  expect(player.current()?.reference).toBe("track:2");
  expect(player.seekPosition()).toBe(0);
});

it("retains the original offset after a refused neighbouring start", async () => {
  const player = setup();
  await player.action("next");
  vi.mocked(playbackStart).mockRejectedValueOnce(new Error("Start refused"));
  await player.togglePlayback();
  expect(player.error()).toBe("Start refused");
  await player.action("previous");
  expect(player.current()?.reference).toBe("track:2");
  expect(player.seekPosition()).toBe(12345);
});

it("does not lend a restored position to another occurrence of the same recording", async () => {
  const owner = JSON.stringify([accountPreferenceOwner(session, "server"), ""]);
  const repeated = [{ ...rows[1]! }, { ...rows[1]! }];
  playbackBookmarkStore(localStorage, owner).write(
    capturePlaybackBookmark(owner, repeated, [1, 0], active)!,
  );
  const player = setup();
  await player.action("next");
  expect(player.current()?.reference).toBe("track:2");
  expect(player.seekPosition()).toBe(0);
  await player.action("previous");
  expect(player.current()?.reference).toBe("track:2");
  expect(player.seekPosition()).toBe(12345);
});

it("keeps polling the audible visit after a replacement configuration is refused", async () => {
  const player = setup();
  await player.togglePlayback();
  vi.mocked(playbackControl).mockRejectedValueOnce(new Error("Settings refused"));
  await expect(player.startPreparedSelection([rows[0]!])).rejects.toThrow("Settings refused");
  const before = vi.mocked(playbackState).mock.calls.length;
  vi.mocked(playbackState).mockResolvedValue({ ...active, position_ms: 20000 });
  await vi.advanceTimersByTimeAsync(180);
  expect(vi.mocked(playbackState).mock.calls.length).toBeGreaterThan(before);
  expect(player.state().position_ms).toBe(20000);
});

it("releases provisional source ownership after a prepared start is refused", async () => {
  const player = setup(true);
  await player.togglePlayback();
  vi.mocked(playbackStart).mockRejectedValueOnce(new Error("Start refused"));
  await expect(
    player.startPreparedSelection([{ ...rows[0]!, reference: "track:@phemios/local/new" }]),
  ).rejects.toThrow("Start refused");
  expect(player.ownsSource("local")).toBe(false);
  expect(player.ownsSource("server")).toBe(true);
  expect(player.current()?.reference).toBe("track:2");
});

it("moves and persists an idle restored cursor without opening audio", async () => {
  const player = setup();
  await player.seek(45000);
  expect(player.seekPosition()).toBe(45000);
  expect(player.state().status).toBe("idle");
  expect(playbackControl).not.toHaveBeenCalled();
  expect(playbackStart).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("pagehide"));
  dispose();
  const next = setup();
  expect(next.seekPosition()).toBe(45000);
  await next.togglePlayback();
  expect(vi.mocked(playbackStart).mock.calls.at(-1)?.[4]).toMatchObject({ positionMs: 45000 });
});

it("keeps Stop at the current head and reopens that position only on Play", async () => {
  const player = setup();
  await player.togglePlayback();
  vi.mocked(playbackControl).mockImplementation(async (command) => {
    if (command === "stop")
      vi.mocked(playbackState).mockResolvedValue({ ...idlePlayback, status: "ended" });
    return idlePlayback;
  });
  await player.action("stop");
  expect(player.state().status).toBe("idle");
  expect(player.state().reference).toBe("track:2");
  expect(player.seekPosition()).toBe(12345);
  await player.seek(33000);
  vi.mocked(playbackState).mockResolvedValue({ ...active, position_ms: 33000 });
  await player.togglePlayback();
  expect(vi.mocked(playbackStart).mock.calls.at(-1)?.[4]).toMatchObject({ positionMs: 33000 });
});
it("publishes cold-resume metadata from native admission before the first poll", async () => {
  const player = setup();
  vi.mocked(playbackStart).mockResolvedValueOnce({ ...active, status: "connecting" });
  vi.mocked(playbackState)
    .mockRejectedValueOnce(Error("Snapshot not available"))
    .mockRejectedValueOnce(Error("Snapshot still unavailable"))
    .mockResolvedValue({ ...active, position_ms: 14000 });
  await player.togglePlayback();
  expect(playbackState).not.toHaveBeenCalled();
  expect(player.state().status).toBe("connecting");
  expect(player.seekPosition()).toBe(12345);
  await vi.advanceTimersByTimeAsync(1000);
  expect(player.state().status).toBe("playing");
  expect(player.seekPosition()).toBe(14000);
  expect(player.error()).toBe("");
  expect(playbackStart).toHaveBeenCalledOnce();
});

it("resumes the final consumed occurrence and position returned by Stop", async () => {
  const player = setup();
  await player.togglePlayback();
  const stopped = {
    ...active,
    status: "idle" as const,
    reference: "track:1",
    index: 0,
    position_ms: 900,
    history_revision: 2,
  };
  vi.mocked(playbackControl).mockResolvedValueOnce(stopped);
  const readsBeforeStop = vi.mocked(playbackState).mock.calls.length;
  await player.action("stop");
  expect(playbackState).toHaveBeenCalledTimes(readsBeforeStop);
  expect(player.current()?.reference).toBe("track:1");
  expect(player.seekPosition()).toBe(900);
  expect(player.state().history_revision).toBe(2);
  vi.mocked(playbackState).mockResolvedValue({ ...stopped, status: "playing" });
  await player.togglePlayback();
  expect(playbackStart).toHaveBeenLastCalledWith(["track:1", "track:2"], "", 0, "without-effects", {
    positionMs: 900,
    order: [1, 0],
    shuffled: false,
  });
});

it.each([0, 1])(
  "preserves a backward seek on Stop using the reported native ticket %d",
  async (id) => {
    const player = setup();
    await player.togglePlayback();
    vi.mocked(playbackControl).mockResolvedValueOnce({ seek_id: 1 });
    await player.seek(6000);
    vi.mocked(playbackControl).mockResolvedValueOnce({
      ...active,
      status: "idle",
      seek_id: id,
      position_ms: id ? 6100 : 12500,
    });
    await player.action("stop");
    expect(player.seekPosition()).toBe(id ? 6100 : 6000);
  },
);

it("persists an acknowledged paused seek before the next native clock snapshot", async () => {
  const player = setup();
  await player.togglePlayback();
  vi.mocked(playbackState).mockResolvedValue({ ...active, status: "paused" });
  await player.action("pause");
  vi.mocked(playbackControl).mockResolvedValue({ seek_id: 1 });
  await player.seek(45000);
  expect(player.state().position_ms).toBe(12345);
  expect(player.seekPosition()).toBe(45000);
  window.dispatchEvent(new Event("pagehide"));
  dispose();
  expect(setup().seekPosition()).toBe(45000);
});

it("waits for the competing public player before both initial output and footer resume", async () => {
  let release!: () => void;
  const handoff = vi.fn(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const player = setup(false, handoff);
  const starting = player.togglePlayback();
  expect(handoff).toHaveBeenCalledOnce();
  expect(playbackStart).not.toHaveBeenCalled();
  release();
  await starting;
  expect(player.state().status).toBe("playing");
  vi.mocked(playbackState).mockResolvedValue({ ...active, status: "paused" });
  await player.action("pause");
  vi.mocked(playbackControl).mockClear();
  const resuming = player.togglePlayback();
  expect(handoff).toHaveBeenCalledTimes(2);
  expect(playbackControl).not.toHaveBeenCalledWith("resume", null);
  vi.mocked(playbackState).mockResolvedValue(active);
  release();
  await resuming;
  expect(playbackControl).toHaveBeenCalledWith("resume", null);
  expect(player.state().status).toBe("playing");
});
it("keeps audio silent when the competing player's pause is refused", async () => {
  const player = setup(false, async () => {
    throw Error("Pause MTV non confirmée");
  });
  await player.togglePlayback();
  expect(playbackStart).not.toHaveBeenCalled();
  expect(player.error()).toBe("Pause MTV non confirmée");
});
