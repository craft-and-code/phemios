import { it, expect, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import { createDiagnosticRead } from "./diagnostic-read";
import { parseGlobalSearch, searchEngines, createGlobalSearchCache } from "./global-search";
import type { AccountSession } from "./server";
const owner = {} as AccountSession;
function page(offset = 0) {
  return {
    q: "needle",
    kind: "artists",
    scanned_at: 1,
    catalog_revision: "revision",
    groups: {
      artists: {
        items: offset
          ? []
          : [
              {
                reference: "artist:@phemios/local/needle",
                title: "Needle",
                detail: "",
                release: null,
              },
            ],
        total: 1,
        offset,
        limit: 8,
      },
    },
  };
}
it("admits exact complete pages and rejects malformed counts, kinds and identities", () => {
  expect(parseGlobalSearch(page(), "needle", "artists", 0, 8).artists?.items[0]?.title).toBe(
    "Needle",
  );
  for (const broken of [
    { ...page(), q: "other" },
    { ...page(), kind: "all" },
    { ...page(), groups: { artists: { ...page().groups.artists, total: 2 } } },
    {
      ...page(),
      groups: {
        artists: {
          ...page().groups.artists,
          items: [{ title: "bad", id: "foreign", detail: "", release: null }],
        },
      },
    },
  ])
    expect(() => parseGlobalSearch(broken, "needle", "artists", 0, 8)).toThrow();
});
it("keeps healthy results when the other engine is unavailable and preserves independent offsets", async () => {
  const calls: unknown[] = [];
  const read = vi.fn(async (path: string, query: Record<string, string>, source: string) => {
    calls.push([path, query.offset, source]);
    if (source === "server") throw Error("offline");
    return path.endsWith("status")
      ? { capabilities: ["global_search_v1"] }
      : page(Number(query.offset));
  });
  const reply = await searchEngines(
    {
      query: "needle",
      kind: "artists",
      offset: 0,
      offsets: { local: 8, server: 0 },
      limit: 8,
      owners: [
        { source: "local", session: owner },
        { source: "server", session: owner },
      ],
    },
    read,
    () => true,
  );
  expect(reply.sources).toHaveLength(1);
  expect(reply.sources[0]?.groups.artists?.offset).toBe(8);
  expect(reply.errors[0]).toContain("offline");
  expect(calls).toContainEqual(["/api/me/v1/global-search", "8", "local"]);
});
it("does not dispatch a private search after its owner/query has retired", async () => {
  let current = true;
  const read = vi.fn(async () => {
    current = false;
    return { capabilities: ["global_search_v1"] };
  });
  expect(
    await searchEngines(
      {
        query: "needle",
        kind: "artists",
        offset: 0,
        limit: 8,
        owners: [{ source: "local", session: owner }],
      },
      read,
      () => current,
    ),
  ).toEqual({ sources: [], errors: [] });
  expect(read).toHaveBeenCalledOnce();
});
it("rejects a result attributed to a different source", async () => {
  const reply = await searchEngines(
    {
      query: "needle",
      kind: "artists",
      offset: 0,
      limit: 8,
      owners: [{ source: "server", session: owner }],
    },
    async (path) => (path.endsWith("status") ? { capabilities: ["global_search_v1"] } : page()),
    () => true,
  );
  expect(reply.sources).toEqual([]);
  expect(reply.errors).toHaveLength(1);
});
it("retains private results across navigation and hides them immediately on an owner change", () =>
  createRoot((dispose) => {
    const [scope, setScope] = createSignal("first"),
      cache = createGlobalSearchCache(scope),
      value = { sources: [], errors: [] };
    cache.set("needle", value);
    expect(cache.get("needle")).toBe(value);
    setScope("second");
    expect(cache.get("needle")).toBeUndefined();
    dispose();
  }));

it("publishes a healthy engine before a stalled second source finishes", async () => {
  let release!: (value: unknown) => void;
  const replies: unknown[] = [];
  const request = async (path: string, _query: Record<string, string>, source: string) => {
    if (path.endsWith("status")) return { capabilities: ["global_search_v1"] };
    if (source === "server")
      return new Promise((done) => {
        release = done;
      });
    return page();
  };
  const pending = searchEngines(
    {
      query: "needle",
      kind: "artists",
      offset: 0,
      limit: 8,
      owners: [
        { source: "local", session: owner },
        { source: "server", session: owner },
      ],
    },
    request,
    () => true,
    (reply) => replies.push(reply),
  );
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(replies).toContainEqual({
    sources: [{ source: "local", groups: page().groups }],
    errors: [],
  });
  release({
    ...page(),
    groups: {
      artists: {
        ...page().groups.artists,
        items: [{ ...page().groups.artists.items[0]!, reference: "artist:@phemios/server/needle" }],
      },
    },
  });
  expect((await pending).sources).toHaveLength(2);
});

it("accepts real display metadata without mistaking it for an invalid page", () => {
  const raw = page();
  const item = raw.groups.artists.items[0]!;
  item.title = "Needle\nEnsemble";
  item.detail = "Long credited name ".repeat(250);
  expect(parseGlobalSearch(raw, "needle", "artists", 0, 8).artists?.items).toEqual([item]);
});

it("reloads active searches after a collection edit and retires an in-flight answer", async () => {
  const finish: ((value: string) => void)[] = [];
  const { cache, read, dispose } = createRoot((dispose) => {
    const cache = createGlobalSearchCache<string>(() => "owner");
    const read = createDiagnosticRead(
      () => ({ generation: cache.generation() }),
      async (_scope, admission) => {
        const cached = cache.get("query");
        if (cached) return cached;
        const result = await new Promise<string>((done) => finish.push(done));
        if (admission.current()) cache.set("query", result);
        return result;
      },
    );
    return { cache, read, dispose };
  });
  try {
    finish[0]!("Old collection");
    await vi.waitFor(() => expect(read.current()).toBe("Old collection"));
    cache.invalidate();
    expect(read.current()).toBeUndefined();
    expect(cache.get("query")).toBeUndefined();
    cache.invalidate();
    finish[1]!("Outdated rename");
    finish[2]!("Current name");
    await vi.waitFor(() => expect(read.current()).toBe("Current name"));
    expect(cache.get("query")).toBe("Current name");
  } finally {
    dispose();
  }
});

it("requests the added music groups only from the engine that advertises them", async () => {
  const empty = { items: [], total: 0, offset: 0, limit: 8 };
  const basic = { artists: empty, albums: empty, tracks: empty, collections: empty };
  const hit = { reference: "work:@phemios/local/suite", title: "Suite", detail: "", release: null };
  const read = vi.fn(async (path: string, query: Record<string, string>, source: string) => {
    if (path === "/api/v1/status")
      return {
        capabilities:
          source === "local" ? ["global_search_v1", "music_search_v1"] : ["global_search_v1"],
      };
    return {
      q: query.q,
      kind: query.kind,
      scanned_at: 1,
      catalog_revision: "revision",
      groups:
        query.music === "true"
          ? {
              ...basic,
              works: { ...empty, total: 1, items: [hit] },
              recordings: empty,
              release_groups: empty,
            }
          : basic,
    };
  });
  const reply = await searchEngines(
    {
      query: "suite",
      kind: "all",
      offset: 0,
      limit: 8,
      owners: [
        { source: "local", session: owner },
        { source: "server", session: owner },
      ],
    },
    read,
    () => true,
  );
  expect(reply.errors).toEqual([]);
  expect(reply.sources[0]?.groups.works?.items).toEqual([hit]);
  expect(reply.sources[1]?.groups.works).toBeUndefined();
  expect(
    read.mock.calls.find(
      ([path, , source]) => path.endsWith("global-search") && source === "server",
    )?.[1].music,
  ).toBeUndefined();
});

it("retains the engine's musical collection rule without interpreting it in the client", async () => {
  const expression = 'browse-v1:{"view":"search","result":"works","query":"needle"}';
  const reply = await searchEngines(
    {
      query: "needle",
      kind: "works",
      offset: 0,
      limit: 8,
      owners: [{ source: "local", session: owner }],
    },
    async (path) =>
      path.endsWith("status")
        ? { capabilities: ["global_search_v1", "music_search_v1"] }
        : {
            ...page(),
            kind: "works",
            groups: {
              works: {
                ...page().groups.artists,
                items: [
                  {
                    reference: "work:@phemios/local/needle",
                    title: "Needle",
                    detail: "",
                    release: null,
                  },
                ],
              },
            },
            collection_expressions: { tracks: expression },
          },
    () => true,
  );
  expect(reply.errors).toEqual([]);
  expect(reply.sources[0]?.collectionExpressions).toEqual({ tracks: expression });
});
