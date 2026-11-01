import { beforeEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { saveCollectionSearch } from "./collection-search";
import { projectRule, parseRuleProjection, type CollectionSearchTarget } from "./query-editor";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const target = {
  row: {
    id: `collection-${"a".repeat(64)}`,
    name: "Evening",
    expression: "genre:Jazz",
    kind: "smart",
    revision: "b".repeat(32),
    can_restore_rule: false,
  },
  name: "Edited evening",
  source: "local",
  owner: { nativeSession: "held", account: { id: "alice", role: "user" } },
} as CollectionSearchTarget;
const projection = {
  expression: "genre:Classical",
  document: {
    version: 1 as const,
    root: { kind: "term" as const, field: "genre", operator: "contains", value: "Classical" },
  },
  fields: [{ name: "genre", operators: ["contains", "is"] }],
  browse_views: ["albums"],
};
beforeEach(() => vi.mocked(requestAede).mockReset());
it("compiles in Aède then updates the same collection and revision, never a replacement", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["query_editor_v1"] })
    .mockResolvedValueOnce(projection)
    .mockResolvedValueOnce({ capabilities: ["collection_rule_edit_v1"] })
    .mockResolvedValueOnce({ ...target.row, name: target.name, expression: projection.expression });
  expect((await saveCollectionSearch(target, projection.document, () => true))?.id).toBe(
    target.row.id,
  );
  expect(requestAede).toHaveBeenNthCalledWith(
    2,
    "/api/me/v1/search/editor",
    {},
    "POST",
    { document: projection.document },
    target.source,
    target.owner,
  );
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id: target.row.id },
    "PATCH",
    { name: target.name, expression: projection.expression, revision: target.row.revision },
    target.source,
    target.owner,
  );
  expect(
    vi.mocked(requestAede).mock.calls.some((call) => call[2] === "PUT" || call[2] === "DELETE"),
  ).toBe(false);
});
it("does not write when compilation fails, an engine is old, or the captured owner retires", async () => {
  vi.mocked(requestAede).mockResolvedValueOnce({ capabilities: [] });
  await expect(
    projectRule({ expression: target.row.expression }, target.source, target.owner, () => true),
  ).rejects.toThrow(/redémarr/);
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede)
    .mockReset()
    .mockResolvedValueOnce({ capabilities: ["query_editor_v1"] })
    .mockRejectedValueOnce(new Error("Invalid condition"));
  await expect(saveCollectionSearch(target, projection.document, () => true)).rejects.toThrow(
    "Invalid condition",
  );
  expect(requestAede).toHaveBeenCalledTimes(2);
  let current = true;
  vi.mocked(requestAede)
    .mockReset()
    .mockResolvedValueOnce({ capabilities: ["query_editor_v1"] })
    .mockImplementationOnce(async () => {
      current = false;
      return projection;
    });
  expect(await saveCollectionSearch(target, projection.document, () => current)).toBeUndefined();
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it("does not retry a revision conflict or accept a manual rule as a graphical edit", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["query_editor_v1"] })
    .mockResolvedValueOnce(projection)
    .mockResolvedValueOnce({ capabilities: ["collection_rule_edit_v1"] })
    .mockRejectedValueOnce(new Error("collection_changed"));
  await expect(saveCollectionSearch(target, projection.document, () => true)).rejects.toThrow(
    "collection_changed",
  );
  expect(requestAede).toHaveBeenCalledTimes(4);
  await expect(
    saveCollectionSearch(
      { ...target, row: { ...target.row, kind: "manual", expression: "", member_count: 0 } },
      projection.document,
      () => true,
    ),
  ).rejects.toThrow(/Réactivez/);
  expect(requestAede).toHaveBeenCalledTimes(4);
});
it("rejects truncated documents rather than presenting empty criteria", () => {
  for (const value of [
    {},
    { ...projection, document: { version: 2, root: projection.document.root } },
    { ...projection, document: { version: 1, root: { kind: "or", children: [] } } },
    { ...projection, fields: [null] },
  ])
    expect(() => parseRuleProjection(value)).toThrow();
});

it("reports malformed field metadata with a readable rule error", () => {
  expect(() => parseRuleProjection({ ...projection, fields: [null] })).toThrow(
    "Règle graphique Aède invalide.",
  );
});
