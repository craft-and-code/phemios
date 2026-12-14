import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import {
  CatalogueFacetPublicationChanged,
  readCatalogueFacets,
  readTrackGenreFacets,
} from "./catalogue-facets";
import type { Snapshot } from "./server";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));

it("loads facet choices beyond the first page and refuses a changed publication", async () => {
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
    catalogueOnDemand: { artists: 201, albums: 201, labels: 0, tracks: 1000000, revision: "7" },
  };
  const keys = Array.from({ length: 201 }, (_, index) => `Genre ${index}`);
  const first = {
    offset: 0,
    limit: 200,
    total: keys.length,
    scanned_at: 42,
    catalog_revision: "7",
    items: keys.slice(0, 200).map((key) => ({ key })),
  };
  const last = { ...first, offset: 200, items: [{ key: keys[200] }] };
  vi.mocked(requestAede)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(last)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ ...last, catalog_revision: "8" });
  const read = () => readCatalogueFacets("genres", "server", session, snapshot, () => true);
  expect(await read()).toEqual(keys);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/v1/presentation/facets",
    { kind: "genres", offset: "200", limit: "200" },
    "GET",
    null,
    "server",
    session,
  );
  await expect(read()).rejects.toBeInstanceOf(CatalogueFacetPublicationChanged);
});

it.each([
  [["catalogue_track_genres_v1"], "track_genres"],
  [["catalogue_album_genres_v1"], "genres"],
] as const)("selects the track genre facet for capabilities %j", async (capabilities, kind) => {
  const owner = {
    server: "https://test.invalid",
    account: { id: "owner", role: "user", username: "user" },
  };
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: owner.server,
    accountId: owner.account.id,
    scannedAt: 42,
    catalogueOnDemand: { artists: 1, albums: 1, labels: 0, tracks: 1, revision: "7" },
  };
  vi.mocked(requestAede)
    .mockReset()
    .mockResolvedValueOnce({ capabilities })
    .mockResolvedValueOnce({
      offset: 0,
      limit: 200,
      total: 1,
      scanned_at: 42,
      catalog_revision: "7",
      items: [{ key: "Fusion" }],
    });
  expect(await readTrackGenreFacets("server", owner, snapshot, () => true)).toEqual(["Fusion"]);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/v1/presentation/facets",
    { kind, offset: "0", limit: "200" },
    "GET",
    null,
    "server",
    owner,
  );
});
