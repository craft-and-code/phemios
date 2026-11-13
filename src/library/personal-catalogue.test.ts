import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPersonalSelection } from "./personal-selection";
import { requestAede } from "../platform/desktop";
import type { AccountSession, Annotation, Snapshot } from "./server";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "listener", username: "listener", role: "user" },
};
const snapshot: Snapshot = {
  artists: [],
  albums: [],
  server: owner.server,
  accountId: owner.account.id,
  scannedAt: 7,
  catalogueOnDemand: { artists: 5000, albums: 50000, tracks: 1000000, labels: 0, revision: "2" },
};
const annotation = (reference: string): Annotation => ({
  reference,
  loved: true,
  rating: 4,
  note: null,
  tags: [],
});
const artist = (reference: string) => ({
  reference,
  name: "Zoé",
  genre: "Rock",
  country: null,
  biography: "",
});
const album = (reference: string) => ({
  reference,
  artist: "artist:other",
  title: reference.slice(8),
  year: 2000,
  tags: [],
  search_fields: ["Élodie"],
});
function reply(query: Record<string, string>, items: unknown[], revision = "2") {
  return {
    offset: 0,
    limit: Number(query.limit),
    items,
    total: items.length,
    scanned_at: 7,
    catalog_revision: revision,
  };
}

it.each(["ratings", "favourites"] as const)(
  "loads all %s from an empty browse cache",
  async (mode) => {
    const login = { ...owner };
    const references = [
      ...Array.from({ length: 52 }, (_, i) => `release:édition ${i}`),
      "artist:zoe",
    ];
    const annotations = Object.fromEntries(references.map((ref) => [ref, annotation(ref)]));
    annotations["release:unmarked"] = {
      ...annotation("release:unmarked"),
      loved: false,
      rating: null,
    };
    annotations["artist:@phemios/local/zoe"] = annotation("artist:@phemios/local/zoe");
    const request = vi
      .mocked(requestAede)
      .mockReset()
      .mockImplementation(async (path, query, _method, _body, source, account) => {
        expect(source).toBe("server");
        expect(account).toBe(login);
        if (path === "/api/v1/status")
          return { capabilities: ["catalogue_reference_batches_v1"] } as never;
        const refs: string[] = JSON.parse(query!.refs!);
        expect(refs).not.toContain("release:unmarked");
        expect(refs).not.toContain("artist:@phemios/local/zoe");
        const projection = path.endsWith("/albums") ? album : artist;
        return reply(
          query!,
          refs.map((reference) => projection(reference)),
        ) as never;
      });
    const host = createRoot((dispose) => {
      const [query, setQuery] = createSignal("");
      const rows = createPersonalSelection(
        {
          albums: () => [],
          artists: () => [],
          source: () => "server",
          session: () => login,
          publicSnapshot: () => snapshot,
          trackSources: () => [],
          annotations,
        },
        {
          mode,
          kind: () => "all",
          query,
          minimum: () => 3,
          maximum: () => 5,
          reverse: () => false,
        },
        async () => ({ offset: 0, limit: 50, total: 0, scanned_at: 7, items: [] }),
      );
      return { rows, setQuery, dispose };
    });
    try {
      await vi.waitFor(() => expect(host.rows.count()).toBe(53));
      expect(request).toHaveBeenCalledTimes(4);
      expect(host.rows.artists().map((row) => row.title)).toEqual(["Zoé"]);
      expect(host.rows.albums()).toHaveLength(52);
      host.setQuery("elodie");
      expect(host.rows.count()).toBe(52);
      expect(request).toHaveBeenCalledTimes(4);
    } finally {
      host.dispose();
    }
  },
);

it("retires pending results on account replacement and rejects a different SQLite publication", async () => {
  let resolveOld!: (value: unknown) => void;
  const request = vi
    .mocked(requestAede)
    .mockReset()
    .mockImplementationOnce(
      async () => ({ capabilities: ["catalogue_reference_batches_v1"] }) as never,
    )
    .mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockImplementationOnce(async () => ({ capabilities: [] }) as never)
    .mockImplementationOnce(
      async (_path, query) => reply(query!, [album("release:edition")], "3") as never,
    )
    .mockImplementationOnce(
      async (_path, query) => reply(query!, [album("release:edition")]) as never,
    );
  const host = createRoot((dispose) => {
    const [account, setAccount] = createSignal({ ...owner });
    const rows = createPersonalSelection(
      {
        albums: () => [],
        artists: () => [],
        source: () => "server",
        session: account,
        publicSnapshot: () => snapshot,
        trackSources: () => [],
        annotations: { "release:edition": annotation("release:edition") },
      },
      {
        mode: "favourites",
        kind: () => "albums",
        query: () => "",
        minimum: () => 1,
        maximum: () => 5,
        reverse: () => false,
      },
      async () => {
        throw new Error("unexpected track request");
      },
    );
    return { rows, setAccount, dispose };
  });
  try {
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    host.setAccount({ ...owner });
    expect(host.rows.albums()).toEqual([]);
    resolveOld(reply({ limit: "1" }, [album("release:edition")]));
    await vi.waitFor(() => expect(host.rows.catalogueRows.error()).toMatch(/resynchronisez/));
    expect(host.rows.albums()).toEqual([]);
    expect(request.mock.calls[3]?.[1]).toEqual({ ref: "release:edition", offset: "0", limit: "1" });
    host.rows.catalogueRows.retry();
    await vi.waitFor(() => expect(host.rows.count()).toBe(1));
  } finally {
    host.dispose();
  }
});
