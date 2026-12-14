import { expect, it, vi } from "vitest";
import {
  saveBrowsingCollection,
  deleteSavedCollection,
  createSavedCollection,
} from "./collection-save";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
it("deletes only the explicitly chosen owner collection and never reports a replacement session's success", async () => {
  vi.mocked(requestAede).mockClear();
  expect(await deleteSavedCollection("Road", "local", () => false)).toBe(false);
  expect(requestAede).not.toHaveBeenCalled();
  let current = true;
  vi.mocked(requestAede).mockImplementationOnce(async () => {
    current = false;
    return null;
  });
  expect(await deleteSavedCollection("Road", "local", () => current)).toBe(false);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Road" },
    "DELETE",
    null,
    "local",
  );
});
it("explains an outdated server before sending unsupported collection writes", async () => {
  vi.mocked(requestAede).mockResolvedValue({ api_version: 1 });
  await expect(saveBrowsingCollection("Era", "browse-v1:{}", () => true)).rejects.toThrow(
    /redémarr/i,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
});
it("creates a rule only for the same session after capability confirmation", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await saveBrowsingCollection("Era", "browse-v1:{}", () => false);
  expect(requestAede).toHaveBeenCalledTimes(1);
  await saveBrowsingCollection("Era", "browse-v1:{}", () => true);
  expect(requestAede).toHaveBeenLastCalledWith("/api/me/v1/collection", { name: "Era" }, "PUT", {
    expression: "browse-v1:{}",
    create_only: true,
  });
});

it("refuses multi-genre rules on servers supporting only legacy browsing", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await expect(
    saveBrowsingCollection("Styles", 'browse-v1:{"genres":["Metal","Rock"]}', () => true),
  ).rejects.toThrow(/plusieurs genres/);
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_genres"],
  });
  await saveBrowsingCollection("Styles", 'browse-v1:{"genres":["Metal","Rock"]}', () => true);
  expect(requestAede).toHaveBeenLastCalledWith("/api/me/v1/collection", { name: "Styles" }, "PUT", {
    expression: 'browse-v1:{"genres":["Metal","Rock"]}',
    create_only: true,
  });
});

it("refuses personal browse criteria on legacy servers and preserves their rating bounds", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  const expression = 'browse-v1:{"view":"rated","ratings":[2,4]}';
  await expect(saveBrowsingCollection("Rated", expression, () => true)).rejects.toThrow(
    /notes|notés/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_personal"],
  });
  await saveBrowsingCollection("Rated", expression, () => true);
  expect(requestAede).toHaveBeenLastCalledWith("/api/me/v1/collection", { name: "Rated" }, "PUT", {
    expression,
    create_only: true,
  });
});

it("refuses tag rules on legacy servers before any mutation", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  const expression = 'browse-v1:{"view":"tags","tags":["music"]}';
  await expect(saveBrowsingCollection("Tags", expression, () => true)).rejects.toThrow(
    /étiquettes/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_tags"],
  });
  await saveBrowsingCollection("Tags", expression, () => true);
  expect(requestAede).toHaveBeenLastCalledWith("/api/me/v1/collection", { name: "Tags" }, "PUT", {
    expression,
    create_only: true,
  });
});

it("saves label rules on their captured source and refuses unsupported labels before mutation", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  const expression = 'browse-v1:{"view":"label","label":"label:independent"}';
  await expect(saveBrowsingCollection("Label", expression, () => true, "local")).rejects.toThrow(
    /label/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  expect(requestAede).toHaveBeenLastCalledWith("/api/v1/status", {}, "GET", undefined, "local");
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_label"],
  });
  await saveBrowsingCollection("Label", expression, () => true, "local");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Label" },
    "PUT",
    { expression, create_only: true },
    "local",
  );
});

it("refuses a colliding new collection without overwriting its existing rule", async () => {
  vi.mocked(requestAede).mockReset();
  let saved = "genre:Jazz";
  vi.mocked(requestAede).mockImplementation(async (_path, _query, _method, body) => {
    const input = body as { expression: string; create_only?: boolean };
    if (input.create_only) throw new Error("Collection already exists");
    saved = input.expression;
    return {};
  });
  await expect(createSavedCollection("Road", "genre:Rock", () => true, "local")).rejects.toThrow(
    "Collection already exists",
  );
  expect(saved).toBe("genre:Jazz");
  vi.mocked(requestAede).mockClear();
  expect(await createSavedCollection("Road", "genre:Rock", () => false, "local")).toBe(false);
  expect(requestAede).not.toHaveBeenCalled();
});

it("sends a canonical name and rejects classic drafts with invalid names or empty rules", async () => {
  const owner = {
    server: "fixture",
    account: { id: "owner", username: "Owner", role: "user" },
  };
  vi.mocked(requestAede).mockReset();
  vi.mocked(requestAede).mockResolvedValue({});
  await expect(
    createSavedCollection("  Road  ", "genre:Rock", () => true, "local", false, owner),
  ).resolves.toBe(true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Road" },
    "PUT",
    { expression: "genre:Rock", create_only: true },
    "local",
    owner,
  );
  vi.mocked(requestAede).mockClear();
  await expect(
    createSavedCollection("é".repeat(129), "genre:Rock", () => true, "local"),
  ).rejects.toThrow();
  await expect(createSavedCollection("Road", "  ", () => true, "local")).rejects.toThrow();
  expect(requestAede).not.toHaveBeenCalled();
});

it("refuses track-filter collections on older engines before any write", async () => {
  vi.mocked(requestAede).mockReset();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await expect(
    saveBrowsingCollection("Tracks", 'browse-v1:{"view":"tracks"}', () => true),
  ).rejects.toThrow("filtres de pistes");
  expect(vi.mocked(requestAede).mock.calls.some((call) => call[2] === "PUT")).toBe(false);
});

it("negotiates composer collections before writing and retains exact engine identities", async () => {
  vi.mocked(requestAede).mockClear();
  const expression = 'browse-v1:{"view":"composers","composers":["artist:writer"]}';
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await expect(saveBrowsingCollection("Writers", expression, () => true)).rejects.toThrow(
    /compositeurs/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_composers"],
  });
  await saveBrowsingCollection("Writers", expression, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Writers" },
    "PUT",
    { expression, create_only: true },
  );
});

it("creates a frozen selection in one write and never creates a temporary intelligent collection", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "collection_rule_edit_v1"],
  });
  await saveBrowsingCollection("Frozen", "browse-v1:{}", () => true, "local", true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Frozen" },
    "PUT",
    { expression: "browse-v1:{}", create_only: true, freeze: true },
    "local",
  );
  expect(vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(1);
});
it("refuses frozen creation before writing to a legacy engine", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await expect(
    saveBrowsingCollection("Frozen", "browse-v1:{}", () => true, "local", true),
  ).rejects.toThrow(/redémarr/);
  expect(requestAede).toHaveBeenCalledOnce();
});

it("deletion follows the selected immutable ID when another collection reuses its displayed name", async () => {
  const id = `collection-${"a".repeat(64)}`;
  const replacement = `collection-${"b".repeat(64)}`;
  const session = {
    nativeSession: "held",
    server: "https://catalog.example",
    account: { id: "alice", username: "Alice", role: "user" as const },
  };
  const rows = new Map([
    [id, "Renamed"],
    [replacement, "Road"],
  ]);
  vi.mocked(requestAede)
    .mockReset()
    .mockImplementation(async (_path, query) => {
      const selector = query as { id?: string; name?: string };
      const selected = selector.id ?? [...rows].find(([, name]) => name === selector.name)?.[0];
      if (!selected || !rows.delete(selected)) throw Error("collection_not_found");
      return null;
    });
  expect(await deleteSavedCollection("Road", "local", () => true, id, session)).toBe(true);
  expect(rows.has(replacement)).toBe(true);
  expect(rows.has(id)).toBe(false);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/me/v1/collection",
    { id },
    "DELETE",
    null,
    "local",
    session,
  );
});
it("does not fall back to a reused name when the selected collection ID has disappeared", async () => {
  const id = `collection-${"c".repeat(64)}`;
  vi.mocked(requestAede).mockReset().mockRejectedValueOnce(Error("collection_not_found"));
  await expect(deleteSavedCollection("Road", "local", () => true, id)).rejects.toThrow(
    "collection_not_found",
  );
  expect(requestAede).toHaveBeenCalledOnce();
  expect(requestAede).toHaveBeenCalledWith(
    "/api/me/v1/collection",
    { id },
    "DELETE",
    null,
    "local",
  );
});

it("preserves the box-set constraint only after the engine confirms support", async () => {
  vi.mocked(requestAede).mockClear();
  const expression =
    'browse-v1:{"view":"boxsets","mode":"none","years":[0,9999],"alphabet":[0,26],"includeUnknownYear":true,"query":""}';
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["dynamic_browse_collections"] });
  await expect(saveBrowsingCollection("Multi-disc", expression, () => true)).rejects.toThrow(
    /coffrets/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockResolvedValue({
    capabilities: ["dynamic_browse_collections", "dynamic_browse_boxsets"],
  });
  await saveBrowsingCollection("Multi-disc", expression, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Multi-disc" },
    "PUT",
    { expression, create_only: true },
  );
});
