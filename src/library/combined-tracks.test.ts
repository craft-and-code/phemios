import { expect, it, vi } from "vitest";
import { combinedTrackReader } from "./combined-tracks";
import { catalogOrigins, effectiveSource, type SourceId } from "./sources";
const page = (source: SourceId, total: number, offset: number, stamp = 10) => ({
  total,
  offset,
  limit: 50,
  scanned_at: stamp,
  items: Array.from({ length: Math.max(0, Math.min(50, total - offset)) }, (_, i) => ({
    reference: `track:@phemios/${source}/${offset + i}`,
    title: "Same name",
    release: null,
    album_title: null,
    duration_ms: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    analysis_available: false,
    spectrum_available: false,
  })),
});
it("combines colliding catalogs across page boundaries without downloading all tracks", async () => {
  const read = vi.fn(async (source: SourceId, at: number) =>
    page(source, source === "local" ? 63 : 125, at),
  );
  const reader = combinedTrackReader(
    [
      { source: "local", identity: "one", scannedAt: 10 },
      { source: "server", identity: "two", scannedAt: 10 },
    ],
    read,
  );
  const result = await reader(50);
  expect(result.total).toBe(188);
  expect(result.items).toHaveLength(50);
  expect(result.items[12]?.reference).toBe("track:@phemios/local/62");
  expect(result.items[13]?.reference).toBe("track:@phemios/server/0");
  const next = await reader(100);
  expect(next.items[0]?.reference).toBe("track:@phemios/server/37");
  expect(next.items.at(-1)?.reference).toBe("track:@phemios/server/86");
  expect(read.mock.calls.map(([source, offset]) => [source, offset])).toEqual([
    ["local", 0],
    ["server", 0],
    ["local", 50],
    ["server", 50],
  ]);
});
it("retains the available catalog with an explicit failed source and retries only that source", async () => {
  let unavailable = true;
  const read = vi.fn(async (source: SourceId, at: number) => {
    if (source === "server" && unavailable) throw new Error("Unavailable");
    return page(source, 2, at);
  });
  const reader = combinedTrackReader(
    [
      { source: "local", identity: "one" },
      { source: "server", identity: "two" },
    ],
    read,
  );
  const result = await reader(0);
  expect(result.items).toHaveLength(2);
  expect(result.unavailable).toEqual([{ source: "server", error: "Error: Unavailable" }]);
  unavailable = false;
  expect((await reader(0)).items).toHaveLength(4);
  expect(read).toHaveBeenCalledTimes(3);
});
it("keeps tracks and their release links within the originating catalogue", async () => {
  const owners = [{ source: "local" as const, identity: "one" }];
  const wrongTrack = combinedTrackReader(owners, async () => page("server", 1, 0));
  const wrongAlbum = combinedTrackReader(owners, async () => ({
    ...page("local", 1, 0),
    items: [
      {
        ...page("local", 1, 0).items[0],
        release: "release:@phemios/server/a",
      },
    ],
  }));
  for (const read of [wrongTrack, wrongAlbum]) {
    const result = await read(0);
    expect(result.items).toEqual([]);
    expect(result.unavailable.map((row) => row.source)).toEqual(["local"]);
  }
});
it("rejects a changed per-source epoch rather than comparing local tracks with the server epoch", async () => {
  const read = vi.fn(async (source: SourceId, at: number) =>
    page(source, 100, at, source === "local" ? (at ? 12 : 11) : 30),
  );
  const reader = combinedTrackReader(
    [
      { source: "local", identity: "one", scannedAt: 11 },
      { source: "server", identity: "two", scannedAt: 30 },
    ],
    read,
  );
  expect((await reader(0)).unavailable).toEqual([]);
  await expect(reader(50)).rejects.toThrow("catalogue a changé");
});
it("hides redundant origins and automatically follows a sole active or retained catalog", () => {
  expect(catalogOrigins(["release:@phemios/local/a"])).toEqual(["local"]);
  expect(catalogOrigins(["release:@phemios/local/a", "release:@phemios/server/a"])).toEqual([
    "local",
    "server",
  ]);
  expect(effectiveSource("server", ["local"], ["local", "server"])).toBe("local");
  expect(effectiveSource("local", ["server"], ["local", "server"])).toBe("server");
  expect(effectiveSource("local", ["local", "server"], ["local", "server"])).toBe("local");
  expect(effectiveSource("server", [], ["local"])).toBe("local");
});
it("honours display sizes without changing the bounded fifty-row wire pages", async () => {
  const read = vi.fn(async (source: SourceId, at: number) =>
    page(source, source === "local" ? 63 : 125, at),
  );
  const reader = combinedTrackReader(
    [
      { source: "local", identity: "one" },
      { source: "server", identity: "two" },
    ],
    read,
  );
  expect((await reader(25, 25)).items).toHaveLength(25);
  const result = await reader(50, 100);
  expect(result.items).toHaveLength(100);
  expect(result.items[12]?.reference).toBe("track:@phemios/local/62");
  expect(result.items[13]?.reference).toBe("track:@phemios/server/0");
  expect(result.items.at(-1)?.reference).toBe("track:@phemios/server/86");
  await expect(reader(0, 10000)).rejects.toThrow();
});

it("loads a deep SQLite window directly and evicts old windows from the bounded cache", async () => {
  const read = vi.fn(async (source: SourceId, at: number) => ({
    ...page(source, 1_000_000, at),
    tracks_revision: "1700000000000000000",
  }));
  const reader = combinedTrackReader([{ source: "server", identity: "one" }], read);
  const last = await reader(999_950);
  expect(last.total).toBe(1_000_000);
  expect(last.items.at(-1)?.reference).toBe("track:@phemios/server/999999");
  expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 999_950]);
  for (let at = 50; at <= 800; at += 50) await reader(at);
  await reader(999_950);
  expect(read.mock.calls.filter(([, offset]) => offset === 999_950)).toHaveLength(2);
  expect(read.mock.calls.filter(([, offset]) => offset === 0)).toHaveLength(1);
});

it("rejects a republished SQLite projection even when the scan second is the same", async () => {
  const reader = combinedTrackReader(
    [{ source: "server", identity: "one" }],
    async (source, at) => ({
      ...page(source, 100, at),
      tracks_revision: at ? "1700000000000000001" : "1700000000000000000",
    }),
  );
  await reader(0);
  await expect(reader(50)).rejects.toThrow("catalogue a changé");
});

it("does not fetch further windows after the catalog read is retired", async () => {
  let current = true,
    finish!: (raw: unknown) => void;
  const read = vi.fn((source: SourceId, at: number) =>
    at === 0
      ? new Promise((done) => {
          finish = done;
        })
      : Promise.resolve(page(source, 100, at)),
  );
  const reader = combinedTrackReader([{ source: "server", identity: "one" }], read);
  const pending = reader(50, 50, () => current);
  current = false;
  finish(page("server", 100, 0));
  await expect(pending).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});

it("keeps a replacement pending window cached when the retired request finishes later", async () => {
  let oldCurrent = true;
  const replies: ((raw: unknown) => void)[] = [];
  const read = vi.fn(() => new Promise((done) => replies.push(done)));
  const reader = combinedTrackReader([{ source: "server", identity: "one" }], read);
  const old = reader(0, 50, () => oldCurrent);
  oldCurrent = false;
  const next = reader(0, 50);
  expect(read).toHaveBeenCalledTimes(2);
  replies[0]!(page("server", 1, 0));
  await expect(old).rejects.toThrow();
  replies[1]!(page("server", 1, 0));
  expect((await next).items).toHaveLength(1);
  expect((await reader(0)).items).toHaveLength(1);
  expect(read).toHaveBeenCalledTimes(2);
});
it("starts no requests for an already cancelled window", async () => {
  const read = vi.fn(async () => page("server", 1, 0));
  const reader = combinedTrackReader([{ source: "server", identity: "one" }], read);
  await expect(reader(0, 50, () => false)).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
});

it("refuses a first track page from a different publication than the synchronized catalogue", async () => {
  const reader = combinedTrackReader(
    [{ source: "server", identity: "one", catalogueRevision: "7" }],
    async (source, at) => ({ ...page(source, 100, at), tracks_revision: "8" }),
  );
  const result = await reader(0);
  expect(result.items).toEqual([]);
  expect(result.unavailable[0]?.error).toContain("catalogue a changé");
});

it("keeps per-source histograms from the first window when opening a later page", async () => {
  const histogram = { years: [{ value: 1984, count: 77 }], alphabet: [{ value: 8, count: 39 }] };
  const read = vi.fn(async (source: SourceId, offset: number) => ({
    ...page(source, 80, offset),
    ...(offset === 0 ? { histogram } : {}),
  }));
  const load = combinedTrackReader([{ source: "server", identity: "one" }], read);
  const answer = await load(50);
  expect(answer.histograms?.get("server")).toEqual(histogram);
  expect(answer.items).toHaveLength(30);
  expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 50]);
});
