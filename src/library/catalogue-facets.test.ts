import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { readCatalogueFacets } from "./catalogue-facets";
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
  await expect(read()).rejects.toThrow(/resynchronisez/);
});
