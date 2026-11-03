import { createRoot } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { createPlayback } from "./playback";
import { idlePlayback } from "./playback-state";
import type { AccountSession } from "./server";
import { requestAede, playbackStart, playbackState } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  requestAede: vi.fn(),
  playbackStart: vi.fn(),
  playbackState: vi.fn(),
  playbackControl: vi.fn(),
  playbackAppend: vi.fn(),
  playbackOutputs: vi.fn(),
}));
const album = {
  reference: "release:album",
  title: "Album",
  artist: null,
  year: null,
  compilation: false,
  tags: [],
};
const tracks = ["one", "two", "three"].map((id) => ({
  reference: `track:${id}`,
  title: id,
  duration_ms: 1000,
  analyses: [],
}));
const row = (id: string, number: number) => ({
  reference: `track:${id}`,
  title: id,
  release: album.reference,
  number,
  album_total: 3,
});
const owner = (): AccountSession => ({
  server: "https://example.invalid",
  account: { id: "alice", username: "alice", role: "user" },
});
beforeEach(() => {
  vi.resetAllMocks();
});
it("uses the engine's filtered album order and remaps an explicit hidden row to its new start index", async () => {
  await createRoot(async (dispose) => {
    const session = owner();
    vi.mocked(requestAede)
      .mockResolvedValueOnce({ capabilities: ["album_track_visibility"] })
      .mockResolvedValueOnce({ items: [row("two", 2), row("three", 3)] });
    vi.mocked(playbackState).mockResolvedValue({
      ...idlePlayback,
      status: "playing",
      reference: "track:two",
      total: 2,
    });
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
      () => {},
      () => session,
    );
    try {
      await player.start(tracks, album, "Artist", 1);
      expect(requestAede).toHaveBeenLastCalledWith(
        "/api/me/v1/presentation/playback",
        { ref: album.reference, track: "track:two" },
        "GET",
        null,
        "server",
        session,
      );
      expect(vi.mocked(playbackStart).mock.calls[0]?.slice(0, 3)).toEqual([
        ["track:two", "track:three"],
        "",
        0,
      ]);
      expect(player.current()?.number).toBe(2);
    } finally {
      player.reset();
      dispose();
    }
  });
});
it("does not launch an album after its owner changes during capability discovery", async () => {
  await createRoot(async (dispose) => {
    let session = owner(),
      finish!: (value: unknown) => void;
    vi.mocked(requestAede).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
      () => {},
      () => session,
    );
    try {
      const pending = player.start(tracks, album, "Artist", 1);
      session = owner();
      finish({ capabilities: ["album_track_visibility"] });
      await pending;
      expect(playbackStart).not.toHaveBeenCalled();
      expect(requestAede).toHaveBeenCalledOnce();
    } finally {
      player.reset();
      dispose();
    }
  });
});

it("replaces a paused album queue when explicitly playing only its current track", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  await createRoot(async (dispose) => {
    const session = owner();
    vi.mocked(requestAede)
      .mockResolvedValueOnce({ capabilities: ["album_track_visibility"] })
      .mockResolvedValueOnce({ items: [row("one", 1), row("two", 2), row("three", 3)] })
      .mockResolvedValueOnce({ items: [row("two", 2)] });
    vi.mocked(playbackState)
      .mockResolvedValueOnce({
        ...idlePlayback,
        status: "playing",
        reference: "track:two",
        total: 3,
        index: 1,
      })
      .mockResolvedValueOnce({
        ...idlePlayback,
        status: "paused",
        reference: "track:two",
        total: 3,
        index: 1,
      })
      .mockResolvedValue({
        ...idlePlayback,
        status: "playing",
        reference: "track:two",
        total: 1,
        index: 0,
      });
    const player = createPlayback(
      () => true,
      () => ({ albums: [album], artists: [] }),
      () => {},
      () => session,
    );
    try {
      await player.start(tracks, album, "Artist", 1);
      await player.action("pause");
      await player.startReference("track:two");
      expect(playbackStart).toHaveBeenCalledTimes(2);
      expect(vi.mocked(playbackStart).mock.calls[1]?.[0]).toEqual(["track:two"]);
      expect(player.queue().length).toBe(1);
    } finally {
      player.reset();
      dispose();
      vi.unstubAllGlobals();
    }
  });
});
