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
function setup() {
  return createRoot((cleanup) => {
    dispose = cleanup;
    return createPlayback(
      () => true,
      () => ({ albums: [], artists: [] }),
      () => {},
      (reference) => (reference.includes("@phemios/local/") ? undefined : session),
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
