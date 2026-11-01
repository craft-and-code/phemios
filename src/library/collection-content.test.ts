import { beforeEach, expect, it, vi } from "vitest";
import {
  collectionSummary,
  createManualCollection,
  editCollectionContent,
  collectionMembers,
} from "./collection-content";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = {
  nativeSession: "held",
  account: { id: "owner", role: "user" },
} as unknown as AccountSession;
const manual = {
  id: `collection-${"a".repeat(64)}`,
  name: "Chosen",
  expression: "",
  kind: "manual",
  revision: "b".repeat(32),
  member_count: 0,
  can_restore_rule: false,
} as const;
beforeEach(() => vi.mocked(requestAede).mockReset());
it("creates a named empty manual collection only after explicit capability admission", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] })
    .mockResolvedValueOnce(manual);
  expect(await createManualCollection("Chosen", "local", owner, () => true)).toEqual(manual);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Chosen" },
    "PUT",
    { kind: "manual", create_only: true },
    "local",
    owner,
  );
});
it("does not write to an old server or a retired account", async () => {
  vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
  await expect(createManualCollection("Chosen", "local", owner, () => true)).rejects.toThrow(
    /redémarr/i,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  let current = true;
  vi.mocked(requestAede).mockImplementationOnce(async () => {
    current = false;
    return { capabilities: ["manual_collections_v1"] };
  });
  expect(await createManualCollection("Chosen", "local", owner, () => current)).toBeUndefined();
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it("sends original scoped references and the captured revision without implementing the engine codec", async () => {
  const reference = "release:@phemios/local/album";
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] })
    .mockResolvedValueOnce({ ...manual, member_count: 3 });
  await editCollectionContent(manual, "add", [reference], "local", owner, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id: manual.id },
    "PATCH",
    { action: "add", revision: manual.revision, references: [reference] },
    "local",
    owner,
  );
  await expect(
    editCollectionContent(
      manual,
      "add",
      ["track:@phemios/server/other"],
      "local",
      owner,
      () => true,
    ),
  ).rejects.toThrow(/Origines/);
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it("does not replay a refused content edit or acknowledge a retired response", async () => {
  const smart = { ...manual, kind: "smart" as const, expression: "genre:Jazz" };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] })
    .mockRejectedValueOnce(new Error("changed"));
  await expect(
    editCollectionContent(smart, "freeze", [], "local", owner, () => true),
  ).rejects.toThrow("changed");
  expect(requestAede).toHaveBeenCalledTimes(2);
  let current = true;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] })
    .mockImplementationOnce(async () => {
      current = false;
      return manual;
    });
  expect(
    await editCollectionContent(smart, "freeze", [], "local", owner, () => current),
  ).toBeUndefined();
});
it("keeps empty and unavailable member pages explicit", async () => {
  vi.mocked(requestAede).mockResolvedValueOnce({
    id: manual.id,
    revision: manual.revision,
    total: 0,
    offset: 0,
    items: [],
  });
  expect((await collectionMembers(manual.id, 0, "local", owner)).items).toEqual([]);
  const entry = {
    reference: "track:@phemios/local/missing.flac",
    title: null,
    detail: "/missing.flac",
    available: false,
  };
  vi.mocked(requestAede).mockResolvedValueOnce({
    id: manual.id,
    revision: manual.revision,
    total: 1,
    offset: 0,
    items: [entry],
  });
  expect((await collectionMembers(manual.id, 0, "local", owner)).items).toEqual([entry]);
});
it("rejects malformed kinds, manual expressions and truncated pages", async () => {
  for (const row of [
    { ...manual, kind: "frozen" },
    { ...manual, expression: "played:>=0" },
    { ...manual, member_count: -1 },
  ])
    expect(() => collectionSummary(row)).toThrow();
  vi.mocked(requestAede).mockResolvedValue({
    id: manual.id,
    revision: manual.revision,
    total: 2,
    offset: 0,
    items: [],
  });
  await expect(collectionMembers(manual.id, 0, "local", owner)).rejects.toThrow();
});
