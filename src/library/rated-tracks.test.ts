import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createRatedTracks, type RatedTrackScope } from "./rated-tracks";
const scope = (id: string): RatedTrackScope => ({
  source: "server",
  owner: { server: "https://music.example", account: { id, username: id, role: "user" } },
  expression: "rating:>=1 rating:<=5",
  catalogue: "fixture",
  annotations: "fixture",
});
const page = (offset = 0, total = 1, title = "First") => ({
  offset,
  limit: 50,
  total,
  scanned_at: 7,
  items: Array.from({ length: Math.min(50, Math.max(0, total - offset)) }, (_, i) => ({
    reference: `track:${offset + i}`,
    title,
    release: null,
    album_title: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    spectrum_available: false,
    analysis_available: false,
    duration_ms: null,
    analyses: [],
  })),
});
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
it("retires private rated-track replies after the selected account changes", async () => {
  let finish!: (value: unknown) => void;
  const read = vi
    .fn()
    .mockImplementationOnce(() => new Promise((r) => (finish = r)))
    .mockResolvedValue(page(0, 1, "Next owner"));
  const [owner, setOwner] = createSignal<RatedTrackScope | undefined>(scope("first"));
  let dispose!: () => void;
  const rows = createRoot((d) => {
    dispose = d;
    return createRatedTracks(owner, read);
  });
  await settle();
  setOwner(scope("second"));
  await settle();
  expect(rows.items()[0]?.title).toBe("Next owner");
  finish(page(0, 1, "Old private result"));
  await settle();
  expect(rows.items()[0]?.title).toBe("Next owner");
  setOwner(undefined);
  await settle();
  expect(rows.items()).toEqual([]);
  dispose();
});
it("binds paging to the current rating/search scope and validates complete pages", async () => {
  const read = vi.fn(async (_scope: RatedTrackScope, offset: number) => page(offset, 51));
  const [owner, setOwner] = createSignal<RatedTrackScope | undefined>(scope("first"));
  let dispose!: () => void;
  const rows = createRoot((d) => {
    dispose = d;
    return createRatedTracks(owner, read);
  });
  await settle();
  rows.setOffset(50);
  await settle();
  expect(rows.offset()).toBe(50);
  expect(rows.items()).toHaveLength(1);
  setOwner({ ...owner()!, expression: "rating:5" });
  await settle();
  expect(rows.offset()).toBe(0);
  expect(read.mock.calls.at(-1)?.[1]).toBe(0);
  read.mockResolvedValueOnce({ ...page(), items: [] });
  await rows.refresh();
  expect(rows.error()).toContain("incomplète");
  dispose();
});

it("returns to the first page when another client removes the last page's ratings", async () => {
  let total = 51;
  const read = vi.fn(async (_scope: RatedTrackScope, offset: number) => page(offset, total));
  const [owner] = createSignal<RatedTrackScope | undefined>(scope("first"));
  let dispose!: () => void;
  const rows = createRoot((d) => {
    dispose = d;
    return createRatedTracks(owner, read);
  });
  try {
    await settle();
    total = 49;
    rows.setOffset(50);
    await settle();
    expect(rows.offset()).toBe(0);
    expect(rows.total()).toBe(49);
    expect(rows.items()).toHaveLength(49);
    expect(read.mock.calls.map((call) => call[1])).toEqual([0, 50, 0]);
  } finally {
    dispose();
  }
});
it("refuses rated tracks from a different scan than the other displayed entities", async () => {
  const held = { ...scope("first"), scannedAt: 6 };
  let dispose!: () => void;
  const rows = createRoot((d) => {
    dispose = d;
    return createRatedTracks(
      () => held,
      async () => page(),
    );
  });
  try {
    await settle();
    expect(rows.items()).toEqual([]);
    expect(rows.error()).toContain("catalogue a changé");
  } finally {
    dispose();
  }
});
it("keeps a single scan across pages even without a cached catalogue timestamp", async () => {
  const read = vi.fn(async (_scope: RatedTrackScope, offset: number) => ({
    ...page(offset, 51),
    scanned_at: offset ? 8 : 7,
  }));
  const held = scope("first");
  let dispose!: () => void;
  const rows = createRoot((d) => {
    dispose = d;
    return createRatedTracks(() => held, read);
  });
  try {
    await settle();
    rows.setOffset(50);
    await settle();
    expect(rows.items()).toEqual([]);
    expect(rows.error()).toContain("catalogue a changé");
  } finally {
    dispose();
  }
});
