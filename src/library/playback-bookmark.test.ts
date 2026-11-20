import { expect, it, vi } from "vitest";
import {
  capturePlaybackBookmark,
  parsePlaybackBookmark,
  playbackBookmarkStore,
} from "./playback-bookmark";
import { idlePlayback } from "./playback-state";
const row = (title: string) => ({
  reference: "track:one",
  title,
  artist: "Artist",
  album: null,
  number: 1,
  albumTotal: 1,
});
const state = {
  ...idlePlayback,
  status: "paused" as const,
  reference: "track:one",
  index: 2,
  position_ms: 12345,
  duration_ms: 90000,
  shuffled: true,
};
it("retains edited order, duplicate occurrences and consumed position while compacting removed slots", () => {
  const saved = capturePlaybackBookmark(
    "owner",
    [row("A"), row("Removed"), row("B")],
    [2, 0],
    state,
  )!;
  expect(saved.rows.map((row) => row.title)).toEqual(["A", "B"]);
  expect(saved.order).toEqual([1, 0]);
  expect(saved.index).toBe(1);
  expect(saved.positionMs).toBe(12345);
  expect(parsePlaybackBookmark(JSON.stringify(saved), "owner")).toEqual(saved);
});
it("rejects foreign owners, malformed orders, mixed sources and non-finite clocks", () => {
  const saved = capturePlaybackBookmark("owner", [row("A"), row("B"), row("C")], [2, 0], state)!;
  for (const patch of [
    { owner: "other" },
    { order: [0, 0] },
    { index: 99 },
    { positionMs: -1 },
    { positionMs: Infinity },
    { rows: [{ ...row("A"), reference: "track:@phemios/local/one" }, row("B")] },
  ])
    expect(() => parsePlaybackBookmark(JSON.stringify({ ...saved, ...patch }), "owner")).toThrow();
});
it("preserves corrupt bytes and refuses overwriting them, with explicit clear recovery", () => {
  const storage = { getItem: () => "{broken", setItem: vi.fn(), removeItem: vi.fn() };
  const store = playbackBookmarkStore(storage, "owner");
  expect(() => store.read()).toThrow();
  const saved = capturePlaybackBookmark("owner", [row("A")], [0], idlePlayback)!;
  expect(() => store.write(saved)).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
  store.clear();
  store.write(saved);
  expect(storage.setItem).toHaveBeenCalledOnce();
});
it("does not save ephemeral CD or external-player state and resets completed offsets", () => {
  expect(
    capturePlaybackBookmark("owner", [row("A")], [0], { ...idlePlayback, source: "cd" }),
  ).toBeUndefined();
  expect(
    capturePlaybackBookmark("owner", [row("A")], [0], { ...idlePlayback, device: "@hqplayer" }),
  ).toBeUndefined();
  expect(
    capturePlaybackBookmark("owner", [row("A")], [0], { ...state, index: 0, status: "ended" })
      ?.positionMs,
  ).toBe(0);
});

it("updates only a compact clock between queue edits and ignores another queue generation", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  const store = playbackBookmarkStore(storage, "owner");
  const saved = capturePlaybackBookmark("owner", [row("A"), row("B"), row("C")], [2, 0], state)!;
  store.write(saved);
  storage.setItem.mockClear();
  store.writePosition(0, 45678, 90000);
  expect(storage.setItem).toHaveBeenCalledOnce();
  expect(storage.setItem.mock.calls[0]![0]).toContain(":clock");
  expect(storage.setItem.mock.calls[0]![1].length).toBeLessThan(256);
  expect(playbackBookmarkStore(storage, "owner").read()).toMatchObject({
    index: 0,
    positionMs: 45678,
  });
  store.write({ ...saved, positionMs: 100 });
  expect(playbackBookmarkStore(storage, "owner").read()?.positionMs).toBe(100);
});

it("does not rewrite an unchanged paused clock and preserves the last checkpoint on storage failure", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn(),
  };
  const store = playbackBookmarkStore(storage, "owner");
  const saved = capturePlaybackBookmark("owner", [row("A")], [0], { ...state, index: 0 })!;
  store.write(saved);
  storage.setItem.mockClear();
  store.writePosition(0, 12345, 90000);
  expect(storage.setItem).not.toHaveBeenCalled();
  storage.setItem.mockImplementationOnce(() => {
    throw Error("Quota");
  });
  expect(() => store.writePosition(0, 50000, 90000)).toThrow("Quota");
  expect(playbackBookmarkStore(storage, "owner").read()?.positionMs).toBe(12345);
});

it("retains a video occurrence and its clock without persisting playback URLs", () => {
  const clip = {
    ...row("Clip"),
    reference: "video:@phemios/server/0000000000000001",
    album: {
      reference: "release:album",
      title: "Album",
      artist: null,
      year: null,
      tags: [],
      compilation: false,
    },
    video: {
      item: {
        id: "0000000000000001",
        name: "01 Clip.mkv",
        bytes: 512,
        duration_ms: 9000,
        mime: "video/x-matroska",
        url: "secret://media",
      },
      compact: true,
      stream: true,
    },
  };
  const saved = capturePlaybackBookmark("owner", [row("A"), clip], [0, 1], {
    ...state,
    index: 1,
    reference: clip.reference,
    position_ms: 2300,
  })!;
  const earlier = {
    ...saved,
    rows: [
      { ...saved.rows[0]!, album: clip.album, albumTotal: 1 },
      { ...saved.rows[1]!, number: 1, albumTotal: 3 },
    ],
  };
  const migrated = parsePlaybackBookmark(JSON.stringify(earlier), "owner");
  expect(migrated.rows[0]?.albumTotal).toBe(4);
  expect(migrated.rows[1]).toMatchObject({
    number: 2,
    albumTotal: 4,
    video: { albumNumbered: true },
  });
  expect(parsePlaybackBookmark(JSON.stringify(migrated), "owner").rows).toEqual(migrated.rows);
  expect(saved.positionMs).toBe(2300);
  expect(saved.rows[saved.index]?.video?.item.name).toBe("01 Clip.mkv");
  expect(JSON.stringify(saved)).not.toContain("secret://");
  expect(() =>
    parsePlaybackBookmark(
      JSON.stringify({
        ...saved,
        rows: [
          row("A"),
          {
            ...clip,
            video: { ...clip.video, item: { ...clip.video.item, id: "0000000000000002" } },
          },
        ],
      }),
      "owner",
    ),
  ).toThrow();
});
