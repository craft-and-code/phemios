import { expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import { catalogueFilters, createDemandCatalogue, demandPage } from "./demand-catalogue";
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
