import { parseRetainedStation } from "../radio/favourites";
import type { Station } from "../radio/directory";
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
  radio_count?: number;
  can_restore_rule: boolean;
}
export interface CollectionMember {
  release?: string | null;
  radio?: Station;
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
    (row.radio_count !== undefined &&
      (!count(row.radio_count) || Number(row.radio_count) > Number(row.member_count))) ||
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
export const collectionChangedEvent = "phemios-collections-changed";

export interface CollectionCreationScope {
  source: SourceId;
  server: string;
  accountId: string;
}

/** A confirmed creation also refreshes a gallery opened while its write was pending. */
export function collectionsChanged(creation?: {
  source: SourceId | undefined;
  owner: AccountSession | undefined;
}) {
  if (typeof window === "undefined") return;
  const { source, owner } = creation ?? {};
  const event =
    source && owner
      ? new CustomEvent<CollectionCreationScope>(collectionChangedEvent, {
          detail: { source, server: owner.server, accountId: owner.account.id },
        })
      : new Event(collectionChangedEvent);
  window.dispatchEvent(event);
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
  collectionsChanged({ source, owner });
  if (!current()) return;
  return collectionSummary(response);
}
/** Non-replayed revision-bound content edits; catalogue expansion and all-or-nothing limits belong to Aède. */
export async function editCollectionContent(
  row: CollectionSummary,
  action: "freeze" | "automatic" | "add" | "remove",
  references: readonly string[],
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
  radios: readonly Station[] = [],
) {
  collectionSummary(row);
  if (references.some((ref) => referenceSource(ref) !== source || !/^(track|release):/.test(ref)))
    throw new Error(t("Origines de collection incompatibles."));
  if (!(await requireManualCollections(source, owner, current))) return;
  if (radios.length) {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    if (!current()) return;
    if (!status.capabilities?.includes("manual_collection_radios_v1"))
      throw Error(t("Mettez à jour puis redémarrez Aède pour les radios dans les collections."));
  }
  const radioMembers = radios.map((radio) => {
    // The existing Aède contract accepts only the station snapshot fields it uses.
    const { website: _website, ...member } = parseRetainedStation(radio);
    return member;
  });
  const response = await requestAede(
    "/api/me/v1/collection",
    { id: row.id },
    "PATCH",
    {
      action,
      revision: row.revision,
      references: [...references],
      ...(radioMembers.length ? { radios: radioMembers } : {}),
    },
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
  kind?: "radio",
) {
  const response = object(
    await requestAede(
      "/api/me/v1/collection/members",
      { id, offset: String(offset), limit: "50", ...(kind ? { kind } : {}) },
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
    if (typeof row.reference === "string" && /^radio:[0-9a-f-]{36}$/i.test(row.reference))
      row.reference = `radio:@phemios/${source}/${row.reference.slice(6)}`;
    if (
      typeof row.reference !== "string" ||
      !(row.reference.startsWith("track:") || row.reference.startsWith("radio:")) ||
      referenceSource(row.reference) !== source ||
      typeof row.available !== "boolean" ||
      typeof row.detail !== "string" ||
      (row.available ? typeof row.title !== "string" : row.title !== null)
    )
      throw new Error(t("Collection Aède invalide."));
    if (row.radio !== undefined) {
      const station = parseRetainedStation(row.radio);
      if (!row.available || row.reference !== `radio:@phemios/${source}/${station.uuid}`)
        throw Error(t("Collection Aède invalide."));
      row.radio = station;
    } else if (!row.reference.startsWith("track:")) throw Error(t("Collection Aède invalide."));
    if (
      row.release !== undefined &&
      row.release !== null &&
      (typeof row.release !== "string" ||
        !row.release.startsWith("release:") ||
        referenceSource(row.release) !== source)
    )
      throw Error(t("Collection Aède invalide."));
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

/** Resolve only pinned radio pages; the server remains the membership and revision authority. */
export async function readCollectionRadios(
  row: CollectionSummary,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
): Promise<Station[] | undefined> {
  if (!current()) return;
  const stations: Station[] = [];
  for (let offset = 0; offset < (row.radio_count ?? 0); offset += 50) {
    const page = await collectionMembers(row.id, offset, source, owner, "radio");
    if (!current()) return;
    if (
      page.revision !== row.revision ||
      page.total !== row.radio_count ||
      page.items.some((item) => !item.radio)
    )
      throw Error(t("La collection a changé. Actualisez-la."));
    stations.push(...page.items.map((item) => item.radio!));
  }
  if (new Set(stations.map((station) => station.uuid)).size !== stations.length)
    throw Error(t("Collection Aède invalide."));
  return stations;
}
