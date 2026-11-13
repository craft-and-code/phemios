import { expect, it, vi } from "vitest";
import { catalogueFilters, demandPage } from "./demand-catalogue";
import { requestAede } from "../platform/desktop";
import { recentAlbumStart } from "./recent-albums";
import type { Filters } from "./types";
import type { Snapshot } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));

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
