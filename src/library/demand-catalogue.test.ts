import { expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import {
  catalogueFilters,
  createDemandCatalogue,
  createDemandEntity,
  demandPage,
} from "./demand-catalogue";
import { browseCataloguePage } from "./catalogue-request";
import { requestAede } from "../platform/desktop";
import { recentAlbumStart } from "./recent-albums";
import type { Filters } from "./types";
import type { AccountSession, Snapshot } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const { useLibrary } = vi.hoisted(() => ({ useLibrary: vi.fn() }));
vi.mock("./context", () => ({ useLibrary }));

it("requests only the chosen album window and refuses rows from a newer catalogue revision", async () => {
  const session = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 51, labels: 1, tracks: 1000000, revision: "7" },
  };
  const page = {
    scanned_at: 42,
    catalog_revision: "7",
    offset: 50,
    limit: 50,
    total: 51,
    items: [{ reference: "release:last", artist: null, title: "Last", year: null, tags: [] }],
  };
  vi.mocked(requestAede)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...page, catalog_revision: "8" });
  const query = { sort: "name", q: "last" };
  expect(
    (await demandPage("albums", "server", session, snapshot, query, 50, 50)).items[0]?.title,
  ).toBe("Last");
  expect(requestAede).toHaveBeenCalledWith(
    "/api/v1/presentation/albums",
    { ...query, offset: "50", limit: "50" },
    "GET",
    null,
    "server",
    session,
  );
  await expect(demandPage("albums", "server", session, snapshot, query, 50, 50)).rejects.toThrow(
    /resynchronisez/,
  );
});

it("reuses browse windows across visits and leaves a new publication, policy or login independent", async () => {
  const session: AccountSession = {
    server: "https://browse-cache.test",
    account: { id: "reader", role: "user", username: "reader" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 51, labels: 1, tracks: 1_000_000, revision: "7" },
  };
  const response = {
    scanned_at: 42,
    catalog_revision: "7",
    offset: 50,
    limit: 50,
    total: 51,
    items: [{ reference: "release:last", artist: null, title: "Last", year: null, tags: [] }],
  };
  const read = (publication = snapshot, owner = session, policy = "allowed") =>
    browseCataloguePage("albums", "server", owner, publication, { sort: "name" }, 50, 50, policy);

  vi.mocked(requestAede).mockReset().mockResolvedValue(response);
  const initial = read();
  expect(read()).toBe(initial);
  expect((await initial).items[0]?.title).toBe("Last");
  expect(await read()).toBe(await initial);
  expect(requestAede).toHaveBeenCalledTimes(1);
  await read({ ...snapshot });
  await read(snapshot, { ...session });
  await read(snapshot, session, "changed");
  expect(requestAede).toHaveBeenCalledTimes(4);

  vi.mocked(requestAede).mockRejectedValueOnce(new Error("busy"));
  await expect(read(snapshot, session, "retry")).rejects.toThrow("busy");
  await expect(read(snapshot, session, "retry")).resolves.toMatchObject({ total: 51 });
  expect(requestAede).toHaveBeenCalledTimes(6);
});

it("adds a bounded recent-date interval only for album catalogue queries", () => {
  const filters: Filters = {
    mode: "none",
    years: [1900, 2026],
    alphabet: [0, 26],
    includeUnknownYear: true,
    query: "",
    recentOnly: true,
  };
  const now = 2_000_000_000;
  expect(catalogueFilters(filters, false, now)).toMatchObject({
    added_min: String(recentAlbumStart(now)),
    added_max: String(now),
  });
  expect(catalogueFilters(filters, false)).not.toHaveProperty("added_min");
  expect(catalogueFilters({ ...filters, recentOnly: false }, false, now)).not.toHaveProperty(
    "added_min",
  );
});

it("retains the selected artist page during a publication and clears it for another account", async () => {
  const session: AccountSession = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const [account, setAccount] = createSignal<AccountSession>(session);
  const [snapshot, setSnapshot] = createSignal<Snapshot>({
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 51, albums: 51, labels: 1, tracks: 1000000, revision: "7" },
  });
  useLibrary.mockReturnValue({
    publicSnapshot: (source: string) => (source === "server" ? snapshot() : undefined),
    localSession: () => undefined,
    serverSession: account,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
  });
  const page = (offset: number, revision = "7") => ({
    scanned_at: 42,
    catalog_revision: revision,
    offset,
    limit: 50,
    total: 51,
    items: Array.from({ length: Math.min(50, 51 - offset) }, (_, index) => ({
      reference: `artist:fixture-${offset + index}`,
      name: `Fixture ${offset + index} (${revision})`,
      genre: "",
      country: null,
      biography: "",
    })),
  });
  let reply!: (value: ReturnType<typeof page>) => void;
  vi.mocked(requestAede)
    .mockReset()
    .mockResolvedValueOnce(page(0))
    .mockResolvedValueOnce(page(50))
    .mockImplementationOnce(() => new Promise((resolve) => (reply = resolve)))
    .mockResolvedValueOnce(page(0, "8"));
  const view = createRoot((dispose) => ({
    dispose,
    read: createDemandCatalogue("artists", () => ({ query: { sort: "name" } })),
  }));
  try {
    await vi.waitFor(() => expect(view.read.current()?.items).toHaveLength(50));
    view.read.setOffset(50);
    await vi.waitFor(() => expect(view.read.current()?.items[0]?.name).toBe("Fixture 50 (7)"));
    setSnapshot((original) => ({
      ...original,
      catalogueOnDemand: { ...original.catalogueOnDemand!, revision: "8" },
    }));
    expect(view.read.offset()).toBe(50);
    expect(view.read.current()?.items[0]?.name).toBe("Fixture 50 (7)");
    await vi.waitFor(() => expect(reply).toBeTypeOf("function"));
    reply(page(50, "8"));
    await vi.waitFor(() => expect(view.read.current()?.items[0]?.name).toBe("Fixture 50 (8)"));
    setAccount({ ...session, account: { ...session.account, id: "other" } });
    expect(view.read.offset()).toBe(0);
    expect(view.read.current()).toBeUndefined();
  } finally {
    view.dispose();
  }
});

it("publishes an artist's albums when remembering them recreates the annotated artist", async () => {
  const session: AccountSession = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 1, labels: 0, tracks: 1, revision: "7" },
  };
  const [artist, setArtist] = createSignal({ reference: "artist:featured", note: "remembered" });
  useLibrary.mockReturnValue({
    publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
    localSession: () => undefined,
    serverSession: () => session,
    parental: { viewScope: () => "" },
    rememberCatalogue: () => setArtist((current) => ({ ...current })),
  });
  vi.mocked(requestAede)
    .mockClear()
    .mockResolvedValueOnce({
      scanned_at: 42,
      catalog_revision: "7",
      offset: 0,
      limit: 50,
      total: 1,
      items: [
        {
          reference: "release:featured",
          artist: artist().reference,
          title: "Featured",
          year: null,
          tags: [],
        },
      ],
    })
    .mockImplementation(() => new Promise(() => {}));
  await new Promise<void>((resolve, reject) =>
    createRoot((dispose) => {
      const catalogue = createDemandCatalogue("albums", () => ({
        source: "server",
        query: { artist: artist().reference },
      }));
      void vi
        .waitFor(
          () => {
            expect(catalogue.current()?.items[0]?.title).toBe("Featured");
            expect(catalogue.loading()).toBe(false);
            expect(requestAede).toHaveBeenCalledTimes(1);
          },
          { timeout: 400 },
        )
        .then(resolve, reject)
        .finally(dispose);
    }),
  );
});

it.each<{ view: string; filters: Record<string, string> }>([
  { view: "Composer Cover Flow", filters: { view: "composers" } },
  { view: "Boxsets", filters: { boxset: "true" } },
  { view: "Compilations", filters: { compilation: "true" } },
])("keeps $view ordering and filters across catalogue batches", async ({ filters }) => {
  const session: AccountSession = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 275, labels: 0, tracks: 275, revision: "7" },
  };
  useLibrary.mockReturnValue({
    publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
    localSession: () => undefined,
    serverSession: () => session,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
  });
  const page = (offset: number, limit: number) => ({
    scanned_at: 42,
    catalog_revision: "7",
    offset,
    limit,
    total: 275,
    items: Array.from({ length: Math.min(limit, 275 - offset) }, (_, index) => ({
      reference: `release:fixture-${offset + index}`,
      artist: null,
      title: `Fixture ${offset + index}`,
      year: null,
      tags: [],
      browse_initial: "Z",
      browse_sort_name: "zosime",
      browse_sort_title: `fixture ${offset + index}`,
    })),
  });
  let finish!: () => void;
  const transport = vi
    .mocked(requestAede)
    .mockReset()
    .mockImplementation(async (_, query) => {
      const offset = Number(query?.offset),
        limit = Number(query?.limit);
      if (offset === 50) await new Promise<void>((resolve) => (finish = resolve));
      return page(offset, limit);
    });
  const [flowing, setFlowing] = createSignal(false);
  const view = createRoot((dispose) => ({
    dispose,
    catalogue: createDemandCatalogue(
      "albums",
      () => ({ query: { sort: "name", ...filters } }),
      flowing,
    ),
  }));
  try {
    await vi.waitFor(() => expect(view.catalogue.current()?.items).toHaveLength(50));
    expect(view.catalogue.current()?.resultCount).toBe(275);
    expect(view.catalogue.loading()).toBe(false);
    expect(view.catalogue.current()?.more).toBe(true);
    setFlowing(true);
    await vi.waitFor(() => expect(typeof finish).toBe("function"));
    expect(view.catalogue.loading()).toBe(true);
    finish();
    await vi.waitFor(() => expect(view.catalogue.current()?.items).toHaveLength(275));
    expect(view.catalogue.loading()).toBe(false);
    expect(view.catalogue.current()?.items.at(-1)?.reference).toBe("release:fixture-274");
    expect(view.catalogue.current()?.browse.get("release:fixture-274")).toEqual({
      initial: "Z",
      name: "zosime",
      title: "fixture 274",
    });
    expect(view.catalogue.current()?.more).toBe(false);
    expect(transport.mock.calls.map(([, query]) => query?.offset)).toEqual(["0", "50", "250"]);
    for (const [, query] of transport.mock.calls) {
      expect(query).toMatchObject(filters);
    }
    expect(useLibrary().rememberCatalogue).toHaveBeenNthCalledWith(
      1,
      "server",
      snapshot,
      "albums",
      expect.any(Array),
    );
    expect(useLibrary().rememberCatalogue).toHaveBeenNthCalledWith(
      3,
      "server",
      snapshot,
      "albums",
      expect.any(Array),
      false,
    );
    expect(useLibrary().rememberCatalogue).toHaveBeenNthCalledWith(
      4,
      "server",
      snapshot,
      "albums",
      expect.any(Array),
      false,
    );
  } finally {
    view.dispose();
  }
});

it("does not reread an exact album or artist when the parent catalogue object changes", async () => {
  const session: AccountSession = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 1, labels: 0, tracks: 1, revision: "7" },
  };
  const [entity, setEntity] = createSignal({ album: "release:fixture", artist: "artist:fixture" });
  useLibrary.mockReturnValue({
    publicSnapshot: () => snapshot,
    sessionFor: () => session,
    parental: { viewScope: () => "" },
    rememberCatalogue: () => setEntity((held) => ({ ...held })),
  });
  const transport = vi
    .mocked(requestAede)
    .mockReset()
    .mockImplementation(async (path, query) => ({
      scanned_at: 42,
      catalog_revision: "7",
      offset: 0,
      limit: 1,
      total: 1,
      items: [
        path.endsWith("/albums")
          ? { reference: query?.ref, artist: null, title: "Fixture", year: null, tags: [] }
          : { reference: query?.ref, name: "Fixture", genre: "", country: null, biography: "" },
      ],
    }));
  const view = createRoot((dispose) => ({
    dispose,
    album: createDemandEntity("albums", () => entity().album),
    artist: createDemandEntity("artists", () => entity().artist),
  }));
  try {
    await vi.waitFor(
      () => {
        expect(view.album.current()?.title).toBe("Fixture");
        expect(view.artist.current()?.name).toBe("Fixture");
        expect(transport).toHaveBeenCalledTimes(2);
      },
      { timeout: 400 },
    );
  } finally {
    view.dispose();
  }
});

it("jumps to independently ranked pages in both libraries and retires landmarks when the filter changes", async () => {
  const local: AccountSession = {
    server: "https://local.invalid",
    account: { id: "local", role: "user", username: "local" },
  };
  const remote: AccountSession = {
    server: "https://remote.invalid",
    account: { id: "remote", role: "user", username: "remote" },
  };
  const snapshot = (owner: AccountSession): Snapshot => ({
    artists: [],
    albums: [],
    scannedAt: 42,
    server: owner.server,
    accountId: owner.account.id,
    catalogueOnDemand: { artists: 0, albums: 200, labels: 0, tracks: 200, revision: "7" },
  });
  const [localSnapshot, setLocalSnapshot] = createSignal(snapshot(local));
  const remoteSnapshot = snapshot(remote);
  useLibrary.mockReturnValue({
    publicSnapshot: (source: string) => (source === "local" ? localSnapshot() : remoteSnapshot),
    localSession: () => local,
    serverSession: () => remote,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
  });
  let remoteIndexAttempts = 0;
  let firstLocalZ = 52;
  vi.mocked(requestAede)
    .mockReset()
    .mockImplementation(async (path, query = {}, _method, _body, source) => {
      if (path === "/api/v1/status") return { capabilities: ["catalogue_alphabet_v1"] };
      if (query.alphabet && !query.q && source === "server" && ++remoteIndexAttempts === 1)
        throw Error("Aède est occupé. Réessayez dans quelques instants.");
      const offset = Number(query.offset),
        limit = Number(query.limit);
      const firstZ = source === "local" ? firstLocalZ : 104;
      const publication = source === "local" ? localSnapshot() : remoteSnapshot;
      const total = query.q ? 1 : firstZ + 2;
      const letterAt = (at: number) => (at < firstZ ? "E" : "Z");
      const ref = (at: number) =>
        source === "local" ? `release:@phemios/local/${at}` : `release:${at}`;
      return {
        scanned_at: publication.scannedAt,
        catalog_revision: publication.catalogueOnDemand!.revision,
        offset,
        limit,
        total,
        ...(query.alphabet
          ? {
              alphabet: query.q
                ? [{ letter: "E", offset: 0, count: 1 }]
                : [
                    { letter: "E", offset: 0, count: firstZ },
                    { letter: "Z", offset: firstZ, count: 2 },
                  ],
            }
          : {}),
        items: Array.from({ length: Math.min(limit, Math.max(0, total - offset)) }, (_, index) => ({
          reference: ref(offset + index),
          artist: null,
          year: null,
          tags: [],
          title: offset + index < firstZ ? "The Écho" : "Zénith",
          browse_initial: letterAt(offset + index),
          browse_sort_name: letterAt(offset + index).toLowerCase(),
        })),
      };
    });
  const [filter, setFilter] = createSignal("");
  const view = createRoot((dispose) => ({
    dispose,
    read: createDemandCatalogue("albums", () => ({
      query: { sort: "name", boxset: "true", ...(filter() ? { q: filter() } : {}) },
      alphabet: true,
    })),
  }));
  try {
    await vi.waitFor(
      () => {
        expect(remoteIndexAttempts).toBe(2);
        expect(view.read.availableLetters()).toEqual(["E", "Z"]);
      },
      { timeout: 2000 },
    );
    expect(view.read.current()?.items.some((row) => row.title === "Zénith")).toBe(false);
    expect(view.read.jumpToLetter("Z")).toBe(view.read.jumpToLetter("Z"));
    await vi.waitFor(() =>
      expect(view.read.current()?.landing).toEqual(["release:@phemios/local/52", "release:104"]),
    );
    const requests = vi
      .mocked(requestAede)
      .mock.calls.filter(
        ([path, query]) =>
          path.endsWith("/albums") && query?.limit === "50" && query.offset !== "0",
      );
    expect(requests.map(([, query, , , source]) => [source, query?.offset])).toEqual([
      ["local", "50"],
      ["server", "100"],
    ]);
    expect(view.read.current()?.browse.get("release:100")?.initial).toBe("E");

    const position = view.read.position();
    expect(position).toMatchObject({ letter: "Z", offset: 0 });
    vi.mocked(requestAede).mockClear();
    const reopened = createRoot((dispose) => ({
      dispose,
      read: createDemandCatalogue(
        "albums",
        () => ({ query: { sort: "name", boxset: "true" }, alphabet: true }),
        false,
        undefined,
        () => position,
      ),
    }));
    try {
      await vi.waitFor(() =>
        expect(reopened.read.current()?.landing).toEqual([
          "release:@phemios/local/52",
          "release:104",
        ]),
      );
      expect(
        vi
          .mocked(requestAede)
          .mock.calls.some(
            ([path, query]) =>
              path.endsWith("/albums") && query?.offset === "0" && query.limit === "50",
          ),
      ).toBe(false);
    } finally {
      reopened.dispose();
    }

    firstLocalZ = 152;
    setLocalSnapshot({ ...snapshot(local), scannedAt: 43 });
    expect(view.read.current()?.landing).toEqual(["release:@phemios/local/52", "release:104"]);
    await vi.waitFor(() =>
      expect(view.read.current()?.landing).toEqual(["release:@phemios/local/152", "release:104"]),
    );
    expect(view.read.offset()).toBe(150);

    view.read.setOffset(view.read.offset() - 50);
    await vi.waitFor(() =>
      expect(view.read.current()?.items.some((row) => row.reference === "release:50")).toBe(true),
    );
    setFilter("echo");
    expect(view.read.jumpToLetter("Z")).toBeUndefined();
    expect(view.read.offset()).toBe(0);
    await vi.waitFor(() => expect(view.read.availableLetters()).toEqual(["E"]));
    expect(view.read.current()?.landing).toEqual([]);
  } finally {
    view.dispose();
  }
});

it("loads composer windows on demand and retains the confirmed list across a retry", async () => {
  const session: AccountSession = {
    server: "https://test.invalid",
    account: { id: "user", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: session.server,
    accountId: session.account.id,
    scannedAt: 42,
    catalogueOnDemand: {
      artists: 300,
      albums: 83334,
      labels: 5000,
      tracks: 1000000,
      revision: "7",
    },
  };
  useLibrary.mockReturnValue({
    publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
    localSession: () => undefined,
    serverSession: () => session,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
  });
  let failed = false;
  const transport = vi
    .mocked(requestAede)
    .mockReset()
    .mockImplementation(async (path, query) => {
      if (path === "/api/v1/status") return { capabilities: ["catalogue_alphabet_v1"] };
      const offset = Number(query?.offset),
        limit = Number(query?.limit);
      if (offset === 50 && !failed) {
        failed = true;
        throw new Error("Fixture interruption");
      }
      return {
        scanned_at: 42,
        catalog_revision: "7",
        offset,
        limit,
        total: 5000,
        ...(query?.alphabet && {
          alphabet: [
            { letter: "A", offset: 0, count: 252 },
            { letter: "V", offset: 252, count: 4748 },
          ],
        }),
        items: Array.from({ length: limit }, (_, index) => ({
          reference: `release:${query?.q ?? "all"}-${offset + index}`,
          title: `Fixture ${offset + index}`,
          artist: null,
          year: null,
          tags: [],
          browse_initial: offset + index < 252 ? "A" : "V",
          browse_sort_name: offset + index < 252 ? "alice" : "violette",
          browse_sort_title: `fixture ${offset + index}`,
        })),
      };
    });
  const [filter, setFilter] = createSignal("");
  const view = createRoot((dispose) => ({
    dispose,
    catalogue: createDemandCatalogue("albums", () => ({
      query: { sort: "name", view: "composers", ...(filter() ? { q: filter() } : {}) },
      scroll: true,
      alphabet: true,
    })),
  }));
  const pages = () =>
    transport.mock.calls.filter(([path, query]) => path.endsWith("/albums") && !query?.alphabet);
  try {
    await vi.waitFor(() => {
      expect(view.catalogue.current()?.items).toHaveLength(50);
      expect(view.catalogue.availableLetters()).toEqual(["A", "V"]);
    });
    expect(pages()).toHaveLength(1);
    expect(view.catalogue.jumpToLetter("V")).toBeDefined();
    expect(view.catalogue.offset()).toBe(0);
    expect(view.catalogue.current()?.items[0]?.reference).toBe("release:all-0");
    expect(view.catalogue.current()?.resultCount).toBe(5000);

    view.catalogue.appendScroll();
    await vi.waitFor(() => expect(view.catalogue.error()).toBe("Fixture interruption"));
    expect(view.catalogue.current()?.items).toHaveLength(50);

    view.catalogue.retryScroll();
    await vi.waitFor(() => expect(view.catalogue.current()?.items).toHaveLength(250));
    expect(pages().map(([, query]) => query?.offset)).toEqual(["0", "50", "50"]);
    expect(view.catalogue.current()?.items.at(-1)?.reference).toBe("release:all-249");
    expect(view.catalogue.current()?.resultCount).toBe(5000);
    view.catalogue.appendScroll();
    await vi.waitFor(() => expect(view.catalogue.current()?.items).toHaveLength(450));
    expect(pages().at(-1)?.[1]).toMatchObject({ offset: "250", limit: "200" });
    expect(view.catalogue.current()?.landing).toEqual(["release:all-252"]);
    expect(view.catalogue.current()?.items[0]?.reference).toBe("release:all-0");

    const saved = view.catalogue.position();
    expect(saved).toMatchObject({ offset: 0, letter: "V" });
    const reopened = createRoot((dispose) => ({
      dispose,
      catalogue: createDemandCatalogue(
        "albums",
        () => ({ query: { sort: "name", view: "composers" }, scroll: true, alphabet: true }),
        false,
        undefined,
        () => saved,
      ),
    }));
    try {
      await vi.waitFor(() => expect(reopened.catalogue.current()?.items).toHaveLength(50));
      expect(reopened.catalogue.current()?.items[0]?.reference).toBe("release:all-0");
      reopened.catalogue.appendScroll();
      await vi.waitFor(() => expect(reopened.catalogue.current()?.items).toHaveLength(250));
      reopened.catalogue.appendScroll();
      await vi.waitFor(() =>
        expect(reopened.catalogue.current()?.landing).toEqual(["release:all-252"]),
      );
      expect(reopened.catalogue.current()?.items[0]?.reference).toBe("release:all-0");
    } finally {
      reopened.dispose();
    }

    const requestsBeforeJump = pages().length;
    expect(view.catalogue.jumpToLetter("A")).toBeDefined();
    expect(view.catalogue.current()?.landing).toEqual(["release:all-0"]);
    expect(pages()).toHaveLength(requestsBeforeJump);

    setFilter("new");
    await vi.waitFor(() =>
      expect(view.catalogue.current()?.items[0]?.reference).toBe("release:new-0"),
    );
    expect(view.catalogue.current()?.items).toHaveLength(50);
    expect(pages().at(-1)?.[1]?.offset).toBe("0");
  } finally {
    view.dispose();
  }
});
