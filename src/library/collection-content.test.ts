import { beforeEach, expect, it, vi } from "vitest";
import {
  collectionSummary,
  readCollectionSummary,
  createManualCollection,
  editCollectionContent,
  collectionMembers,
  readCollectionRadios,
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

it("saves smart name and rule together with the captured revision", async () => {
  const { editCollectionDefinition } = await import("./collection-content");
  const smart = { ...manual, kind: "smart" as const, expression: "loved", can_restore_rule: false };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["collection_rule_edit_v1"] })
    .mockResolvedValueOnce({
      ...smart,
      name: "Renamed",
      expression: "genre:Jazz",
      revision: "c".repeat(32),
    });
  const result = await editCollectionDefinition(
    smart,
    "Renamed",
    "genre:Jazz",
    "local",
    owner,
    () => true,
  );
  expect(result?.name).toBe("Renamed");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id: smart.id },
    "PATCH",
    { name: "Renamed", expression: "genre:Jazz", revision: smart.revision },
    "local",
    owner,
  );
});
it("manual metadata edits preserve opaque membership and do not send an expression", async () => {
  const { editCollectionDefinition } = await import("./collection-content");
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["collection_rule_edit_v1"] })
    .mockResolvedValueOnce({ ...manual, name: "Renamed" });
  await editCollectionDefinition(manual, "Renamed", undefined, "local", owner, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id: manual.id },
    "PATCH",
    { name: "Renamed", revision: manual.revision },
    "local",
    owner,
  );
});
it("refuses rule edits on unsupported engines and does not acknowledge retired replies", async () => {
  const { editCollectionDefinition } = await import("./collection-content");
  vi.mocked(requestAede).mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] });
  await expect(
    editCollectionDefinition(manual, "Renamed", undefined, "local", owner, () => true),
  ).rejects.toThrow(/redémarr/);
  let current = true;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["collection_rule_edit_v1"] })
    .mockImplementationOnce(async () => {
      current = false;
      return manual;
    });
  expect(
    await editCollectionDefinition(manual, "Renamed", undefined, "local", owner, () => current),
  ).toBeUndefined();
});

// Exact lookup must not depend on the first fifty rows of the Collections manager.
it("resolves an exact collection and retires responses before validating or opening them", async () => {
  vi.mocked(requestAede).mockResolvedValueOnce(manual);
  expect(await readCollectionSummary(manual.id, "server", owner, () => true)).toEqual(manual);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/me/v1/collection",
    { id: manual.id },
    "GET",
    null,
    "server",
    owner,
  );
  vi.mocked(requestAede).mockResolvedValueOnce({ ...manual, id: `collection-${"c".repeat(64)}` });
  await expect(readCollectionSummary(manual.id, "server", owner, () => true)).rejects.toThrow();
  let current = true;
  vi.mocked(requestAede).mockImplementationOnce(async () => {
    current = false;
    return null;
  });
  expect(await readCollectionSummary(manual.id, "server", owner, () => current)).toBeUndefined();
  vi.mocked(requestAede).mockClear();
  expect(await readCollectionSummary(manual.id, "server", owner, () => false)).toBeUndefined();
  expect(requestAede).not.toHaveBeenCalled();
});

const station = {
  uuid: "12345678-1234-4234-8234-123456789abc",
  name: "Example Radio",
  country: "France",
  tags: "rock",
  codec: "MP3",
  bitrate: 128,
};
it("edits music and radio snapshots atomically only on capable engines", async () => {
  for (const action of ["add", "remove"] as const) {
    vi.mocked(requestAede)
      .mockReset()
      .mockResolvedValueOnce({ capabilities: ["manual_collections_v1"] })
      .mockResolvedValueOnce({ capabilities: ["manual_collection_radios_v1"] })
      .mockResolvedValueOnce(manual);
    const references = ["track:@phemios/local/one"];
    await editCollectionContent(manual, action, references, "local", owner, () => true, [
      { ...station, website: "https://radio.example.org/" },
    ]);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/me/v1/collection",
      { id: manual.id },
      "PATCH",
      { action, revision: manual.revision, references, radios: [station] },
      "local",
      owner,
    );
  }
  vi.mocked(requestAede)
    .mockReset()
    .mockResolvedValue({ capabilities: ["manual_collections_v1"] });
  await expect(
    editCollectionContent(manual, "add", [], "local", owner, () => true, [station]),
  ).rejects.toThrow(/redémarr/);
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it("reads only revision-bound radio pages and rejects a mismatched identity", async () => {
  const summary = { ...manual, member_count: 2, radio_count: 1 };
  const page = {
    id: manual.id,
    revision: manual.revision,
    total: 1,
    offset: 0,
    items: [
      {
        reference: `radio:${station.uuid}`,
        title: station.name,
        detail: station.country,
        available: true,
        radio: station,
      },
    ],
  };
  vi.mocked(requestAede).mockResolvedValueOnce(page);
  expect(await readCollectionRadios(summary, "local", owner, () => true)).toEqual([station]);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection/members",
    { id: manual.id, offset: "0", limit: "50", kind: "radio" },
    "GET",
    null,
    "local",
    owner,
  );
  vi.mocked(requestAede).mockResolvedValueOnce({ ...page, revision: "c".repeat(32) });
  await expect(readCollectionRadios(summary, "local", owner, () => true)).rejects.toThrow(/changé/);
  vi.mocked(requestAede).mockResolvedValueOnce({
    ...page,
    items: [{ ...page.items[0], reference: `radio:@phemios/local/prefix${station.uuid}` }],
  });
  await expect(collectionMembers(manual.id, 0, "local", owner, "radio")).rejects.toThrow();
});
