import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { validCollectionId } from "../navigation/collection-menu";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";

export interface CollectionSummary {
  id: string;
  name: string;
  expression: string;
  kind: "smart" | "manual";
  revision: string;
  member_count?: number;
  can_restore_rule: boolean;
}
export interface CollectionMember {
  reference: string;
  title: string | null;
  detail: string;
  available: boolean;
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Collection Aède invalide."));
  return value as Record<string, unknown>;
};
const revision = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 4096;
/** Validate server metadata; opaque manual definitions and membership rules stay in Aède. */
export function collectionSummary(value: unknown): CollectionSummary {
  const row = object(value);
  if (
    !validCollectionId(row.id) ||
    typeof row.name !== "string" ||
    !row.name ||
    typeof row.expression !== "string" ||
    !revision(row.revision) ||
    typeof row.can_restore_rule !== "boolean" ||
    (row.kind !== "smart" && row.kind !== "manual") ||
    (row.kind === "manual"
      ? row.expression !== "" || !count(row.member_count)
      : !row.expression || row.expression.length > 8192)
  )
    throw new Error(t("Collection Aède invalide."));
  return row as unknown as CollectionSummary;
}
/** Resolve an exact collection independently of whichever list page is currently visible. */
export async function readCollectionSummary(
  id: string,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
): Promise<CollectionSummary | undefined> {
  if (!current()) return;
  if (!validCollectionId(id)) throw Error(t("Collection Aède invalide."));
  const raw = await requestAede("/api/me/v1/collection", { id }, "GET", null, source, owner);
  if (!current()) return;
  const row = collectionSummary(raw);
  if (row.id !== id) throw Error(t("Collection Aède invalide."));
  return row;
}
export async function requireManualCollections(
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  if (!current()) return false;
  const response = await requestAede<{ capabilities?: unknown }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return false;
  if (
    !Array.isArray(response?.capabilities) ||
    !response.capabilities.includes("manual_collections_v1")
  )
    throw new Error(t("Mettez à jour puis redémarrez Aède pour les collections manuelles."));
  return true;
}
export function collectionsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("phemios-collections-changed"));
}
/** A new empty manual collection needs only its name; no placeholder query can match the library. */
export async function createManualCollection(
  name: string,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  if (!(await requireManualCollections(source, owner, current))) return;
  const response = await requestAede(
    "/api/me/v1/collection",
    { name: name.trim() },
    "PUT",
    { kind: "manual", create_only: true },
    source,
    owner,
  );
  if (!current()) return;
  const row = collectionSummary(response);
  collectionsChanged();
  return row;
}
/** Non-replayed revision-bound content edits; catalogue expansion and all-or-nothing limits belong to Aède. */
export async function editCollectionContent(
  row: CollectionSummary,
  action: "freeze" | "automatic" | "add" | "remove",
  references: readonly string[],
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  collectionSummary(row);
  if (references.some((ref) => referenceSource(ref) !== source || !/^(track|release):/.test(ref)))
    throw new Error(t("Origines de collection incompatibles."));
  if (!(await requireManualCollections(source, owner, current))) return;
  const response = await requestAede(
    "/api/me/v1/collection",
    { id: row.id },
    "PATCH",
    { action, revision: row.revision, references: [...references] },
    source,
    owner,
  );
  if (!current()) return;
  const updated = collectionSummary(response);
  if (updated.id !== row.id) throw new Error(t("Collection Aède invalide."));
  collectionsChanged();
  return updated;
}
/** One private member page includes unavailable retained entries, qualified by the same source. */
export async function collectionMembers(
  id: string,
  offset: number,
  source: SourceId,
  owner: AccountSession,
) {
  const response = object(
    await requestAede(
      "/api/me/v1/collection/members",
      { id, offset: String(offset), limit: "50" },
      "GET",
      null,
      source,
      owner,
    ),
  );
  if (
    response.id !== id ||
    !revision(response.revision) ||
    !count(response.total) ||
    response.offset !== offset ||
    !Array.isArray(response.items) ||
    response.items.length !== Math.min(50, Math.max(0, response.total - offset))
  )
    throw new Error(t("Collection Aède invalide."));
  const items = response.items.map((value) => {
    const row = object(value);
    if (
      typeof row.reference !== "string" ||
      !row.reference.startsWith("track:") ||
      referenceSource(row.reference) !== source ||
      typeof row.available !== "boolean" ||
      typeof row.detail !== "string" ||
      (row.available ? typeof row.title !== "string" : row.title !== null)
    )
      throw new Error(t("Collection Aède invalide."));
    return row as unknown as CollectionMember;
  });
  if (new Set(items.map((r) => r.reference)).size !== items.length)
    throw new Error(t("Collection Aède invalide."));
  return { items, total: response.total, revision: response.revision };
}

/** Save name and, for intelligent collections, the rule in one revision-bound write. */
export async function editCollectionDefinition(
  row: CollectionSummary,
  name: string,
  expression: string | undefined,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  collectionSummary(row);
  if (!current()) return;
  const status = await requestAede<{ capabilities?: unknown }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return;
  if (
    !Array.isArray(status?.capabilities) ||
    !status.capabilities.includes("collection_rule_edit_v1")
  )
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour modifier les règles des collections."),
    );
  const result = await requestAede(
    "/api/me/v1/collection",
    { id: row.id },
    "PATCH",
    {
      name: name.trim(),
      revision: row.revision,
      ...(expression === undefined ? {} : { expression }),
    },
    source,
    owner,
  );
  if (!current()) return;
  const updated = collectionSummary(result);
  if (updated.id !== row.id || updated.kind !== row.kind)
    throw new Error(t("Collection Aède invalide."));
  collectionsChanged();
  return updated;
}
