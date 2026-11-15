import { createRoot, createSignal } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { createCollectionAlbums, type CollectionAlbumScope } from "./collection-albums";
import { requestAede } from "../platform/desktop";
import { demoAlbums, demoArtists } from "../demo/catalog";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import { filterAlbums } from "./filtering";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const scope = (): CollectionAlbumScope => ({
  name: "Jazz",
  id: `collection-${"1".repeat(64)}`,
  session: diagnosticOwner("fixture"),
  source: "local",
  albums: demoAlbums,
});
beforeEach(() => {
  vi.mocked(requestAede).mockReset();
});

it("requests the immutable target and keeps all album filters within the admitted subset", async () => {
  const held = scope(),
    selected = demoAlbums.slice(0, 2);
  vi.mocked(requestAede).mockResolvedValue({ items: selected.map((album) => album.reference) });
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createCollectionAlbums(() => held);
  });
  try {
    expect(read.loading()).toBe(true);
    await settle();
    expect(requestAede).toHaveBeenCalledWith(
      "/api/me/v1/collection/albums",
      { id: held.id },
      "GET",
      null,
      "local",
      held.session,
    );
    expect(read.current()).toEqual(selected);
    const filters = {
      mode: "none" as const,
      years: [0, 9999] as const,
      alphabet: [0, 26] as const,
      includeUnknownYear: true,
      query: "",
    };
    expect(filterAlbums(read.current()!, demoArtists, filters)).toEqual(selected);
    expect(
      filterAlbums(read.current()!, demoArtists, { ...filters, query: "No such album" }),
    ).toEqual([]);
    expect(read.current()).toHaveLength(2);
    expect(read.current()?.length).toBeLessThan(demoAlbums.length);
  } finally {
    dispose();
  }
});

it.each([{ items: null }, { items: [17] }, { items: ["album:unknown"] }])(
  "refuses malformed or stale references instead of showing the full catalog: %j",
  async (response) => {
    const held = scope();
    vi.mocked(requestAede).mockResolvedValue(response);
    let dispose!: () => void;
    const read = createRoot((cleanup) => {
      dispose = cleanup;
      return createCollectionAlbums(() => held);
    });
    try {
      await settle();
      expect(read.current()).toBeUndefined();
      expect(read.error()).not.toBe("");
      expect(read.loading()).toBe(false);
    } finally {
      dispose();
    }
  },
);

it("retires old target, source, account and catalog answers without accepting a same-name replacement", async () => {
  const first = scope();
  const [held, setHeld] = createSignal<CollectionAlbumScope | false>(first);
  const late: ((value: unknown) => void)[] = [];
  vi.mocked(requestAede).mockImplementation(
    () => new Promise((resolve) => late.push(resolve)) as ReturnType<typeof requestAede>,
  );
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createCollectionAlbums(held);
  });
  try {
    setHeld({ ...first, id: `collection-${"2".repeat(64)}` });
    setHeld({ ...first, source: "server" });
    setHeld({ ...first, session: diagnosticOwner("replacement") });
    setHeld({ ...first, albums: [...demoAlbums] });
    expect(read.loading()).toBe(true);
    expect(late).toHaveLength(5);
    late[4]!({ items: [demoAlbums[1]!.reference] });
    await settle();
    expect(read.current()).toEqual([demoAlbums[1]]);
    for (const resolve of late.slice(0, 4)) resolve({ items: [demoAlbums[0]!.reference] });
    await settle();
    expect(read.current()).toEqual([demoAlbums[1]]);
    setHeld(false);
    expect(read.current()).toBeUndefined();
    expect(read.loading()).toBe(false);
    expect(read.error()).toBe("");
  } finally {
    dispose();
  }
});

it("keeps errors explicit, retries with the captured owner and retires disposed reads", async () => {
  const held = scope();
  vi.mocked(requestAede)
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce({ items: [] });
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createCollectionAlbums(() => held);
  });
  await settle();
  expect(read.error()).toBe("Unavailable");
  await read.refetch();
  await settle();
  expect(read.current()).toEqual([]);
  expect(read.error()).toBe("");
  expect(vi.mocked(requestAede).mock.calls[1]?.[5]).toBe(held.session);
  dispose();
  let resolve!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }) as ReturnType<typeof requestAede>,
  );
  const retired = createRoot((cleanup) => {
    dispose = cleanup;
    return createCollectionAlbums(() => held);
  });
  dispose();
  resolve({ items: [demoAlbums[0]!.reference] });
  await settle();
  expect(retired.current()).toBeUndefined();
  expect(retired.loading()).toBe(false);
});

it("refreshes mounted membership after edits and removes its listener on disposal", async () => {
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  const held = scope();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ items: [demoAlbums[0]!.reference] })
    .mockResolvedValueOnce({ items: [] });
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createCollectionAlbums(() => held);
  });
  try {
    await settle();
    expect(read.current()).toEqual([demoAlbums[0]]);
    events.dispatchEvent(new Event("phemios-collections-changed"));
    expect(read.loading()).toBe(true);
    expect(read.current()).toEqual([demoAlbums[0]]);
    await settle();
    expect(read.current()).toEqual([]);
    dispose();
    events.dispatchEvent(new Event("phemios-collections-changed"));
    expect(requestAede).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
    vi.unstubAllGlobals();
  }
});

it("resolves collection albums outside the SQLite browse cache", async () => {
  const held: CollectionAlbumScope = {
    ...scope(),
    source: "server",
    albums: [],
    snapshot: {
      server: "https://music.example",
      accountId: "fixture",
      scannedAt: 7,
      artists: [],
      albums: [],
      catalogueOnDemand: { artists: 1, albums: 1000, tracks: 10000, labels: 0, revision: "12" },
    },
  };
  const refs = ["release:first", "release:second"];
  vi.mocked(requestAede).mockImplementation(async (path, query) => {
    if (path === "/api/me/v1/collection/albums") return { items: refs } as never;
    if (path === "/api/v1/status")
      return { capabilities: ["catalogue_reference_batches_v1"] } as never;
    expect(path).toBe("/api/v1/presentation/albums");
    expect(JSON.parse(query!.refs!)).toEqual(refs);
    return {
      scanned_at: 7,
      catalog_revision: "12",
      offset: 0,
      limit: 2,
      total: 2,
      items: refs.map((reference) => ({
        reference,
        title: reference,
        artist: null,
        year: 2000,
        compilation: false,
        tags: [],
      })),
    } as never;
  });
  const host = createRoot((dispose) => ({ read: createCollectionAlbums(() => held), dispose }));
  try {
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(host.read.error()).toBe("");
    expect(host.read.current()?.map((row) => row.reference)).toEqual(refs);
  } finally {
    host.dispose();
  }
});

it.each(["local", "server"] as const)(
  "opens off-page %s collection albums with older SQLite engines",
  async (source) => {
    const reference = source === "local" ? "release:@phemios/local/first" : "release:first";
    const held: CollectionAlbumScope = {
      ...scope(),
      source,
      albums: [],
      snapshot: {
        server: "https://legacy.example",
        accountId: "fixture",
        scannedAt: 7,
        artists: [],
        albums: [],
        catalogueOnDemand: { artists: 1, albums: 1000, tracks: 10000, labels: 0, revision: "12" },
      },
    };
    vi.mocked(requestAede).mockImplementation(async (path, query) => {
      if (path === "/api/me/v1/collection/albums") return { items: [reference] } as never;
      if (path === "/api/v1/status") return { capabilities: [] } as never;
      expect(path).toBe("/api/v1/presentation/albums");
      expect(query).toEqual({ ref: reference, offset: "0", limit: "1" });
      return {
        scanned_at: 7,
        catalog_revision: "12",
        offset: 0,
        limit: 1,
        total: 1,
        items: [
          {
            reference,
            title: "Off-page edition",
            artist: null,
            year: 2000,
            compilation: false,
            tags: [],
            cover: true,
          },
        ],
      } as never;
    });
    const host = createRoot((dispose) => ({ read: createCollectionAlbums(() => held), dispose }));
    try {
      await vi.waitFor(() => expect(host.read.loading()).toBe(false));
      expect(host.read.error()).toBe("");
      expect(host.read.current()).toMatchObject([{ reference, cover: true }]);
    } finally {
      host.dispose();
    }
  },
);

it("does not refetch an indexed collection when the unrelated album cache changes", async () => {
  const initial: CollectionAlbumScope = {
    ...scope(),
    source: "server",
    albums: [],
    snapshot: {
      server: "https://music.example",
      accountId: "fixture",
      scannedAt: 7,
      artists: [],
      albums: [],
      catalogueOnDemand: { artists: 1, albums: 1000, tracks: 10000, labels: 0, revision: "12" },
    },
  };
  const [held, setHeld] = createSignal(initial);
  vi.mocked(requestAede).mockResolvedValue({ items: [] });
  const host = createRoot((dispose) => ({ read: createCollectionAlbums(held), dispose }));
  try {
    await settle();
    expect(host.read.current()).toEqual([]);
    setHeld({ ...initial, albums: demoAlbums });
    await settle();
    expect(requestAede).toHaveBeenCalledOnce();
    expect(host.read.current()).toEqual([]);
  } finally {
    host.dispose();
  }
});
