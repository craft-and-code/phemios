import { expect, it, vi } from "vitest";
import { readLibrarySelection } from "./selection-read";
import { requestAede } from "../platform/desktop";
import { readPlaybackReference } from "./album-visibility";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(async () => ({ items: [] })) }));
vi.mock("./album-visibility", () => ({
  readPlaybackReference: vi.fn(async () => ({ items: [] })),
}));
it("keeps all canonical album originals available to the export planner while playback retains omissions", async () => {
  const owner = {
    server: "https://example.org",
    account: { id: "one", role: "user", username: "one" },
  } as AccountSession;
  const row = {
    key: "album",
    source: "local" as const,
    title: "Album",
    detail: "",
    reference: "release:@phemios/local/album",
  };
  await readLibrarySelection(row, owner, [], 1, () => true, true);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/v1/presentation/playback",
    { ref: row.reference },
    "GET",
    null,
    "local",
    owner,
  );
  expect(readPlaybackReference).not.toHaveBeenCalled();
  await readLibrarySelection(row, owner, [], 1, () => true);
  expect(readPlaybackReference).toHaveBeenCalledWith(
    row.reference,
    owner,
    expect.any(Function),
    undefined,
    undefined,
    true,
  );
});

it("resolves a picked collection by its ID, without looking up its old name", async () => {
  const owner: AccountSession = {
    server: "https://example.org",
    account: { id: "one", role: "user", username: "one" },
  };
  const id = `collection-${"a".repeat(64)}`;
  vi.mocked(requestAede).mockRejectedValueOnce(Error("Collection deleted"));
  await expect(
    readLibrarySelection(
      {
        key: id,
        source: "server",
        title: "Old name",
        detail: "",
        collection: "Old name",
        collectionId: id,
      },
      owner,
      [],
      1,
      () => true,
    ),
  ).rejects.toThrow("Collection deleted");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id },
    "GET",
    null,
    "server",
    owner,
  );
});
