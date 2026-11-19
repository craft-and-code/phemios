import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import {
  readFavouriteCollectionCount,
  readFavouriteCollections,
  saveCollectionFavourite,
} from "./collection-card-actions";
import type { AccountSession } from "./server";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));

it("loads only favourite collections and addresses the favourite write to the same private owner", async () => {
  const owner: AccountSession = {
    server: "https://example.invalid",
    account: { id: "listener", username: "listener", role: "user" },
  };
  const id = "collection-" + "a".repeat(64);
  const revision = "b".repeat(32);
  const row = {
    id,
    revision,
    name: "Sunday",
    expression: "genre:Jazz",
    kind: "smart",
    can_restore_rule: false,
    favourite: true,
    listen_later: false,
    release_refs: ["release:@phemios/local/private-art"],
    created_at: 42,
  };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["collection_cover_actions_v1"] })
    .mockResolvedValueOnce({ items: [row], total: 1, scanned_at: 2, offset: 0, limit: 50 })
    .mockResolvedValueOnce({ ...row, favourite: false });
  const result = await readFavouriteCollections("local", owner, () => true);
  expect(result.rows).toMatchObject([
    { id, favourite: true, listen_later: false, covers: row.release_refs },
  ]);
  expect(requestAede).toHaveBeenNthCalledWith(
    2,
    "/api/me/v1/collections",
    { favourites: "true", offset: "0", limit: "50" },
    "GET",
    null,
    "local",
    owner,
  );
  await saveCollectionFavourite(id, false, "local", owner);
  expect(requestAede).toHaveBeenNthCalledWith(
    3,
    "/api/me/v1/collection",
    { id },
    "PATCH",
    { favourite: false },
    "local",
    owner,
  );
});

it("counts the owner's whole favourites directory in one bounded page", async () => {
  const owner: AccountSession = {
    server: "https://example.invalid",
    account: { id: "counter", username: "counter", role: "user" },
  };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({
      capabilities: ["collection_directory_v1", "collection_cover_actions_v1"],
    })
    .mockResolvedValueOnce({ total: 57 });
  expect(await readFavouriteCollectionCount("local", owner, () => true)).toBe(57);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collections",
    { favourites: "true", directory: "true", limit: "1" },
    "GET",
    null,
    "local",
    owner,
  );
});
