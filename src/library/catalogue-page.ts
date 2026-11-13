import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { parseAlbum, parseArtist, type AccountSession, type Snapshot } from "./server";
import { referenceSource, type SourceId } from "./sources";
import type { Album, Artist } from "./types";

export type Kind = "albums" | "artists";
type Row<K extends Kind> = K extends "albums" ? Album : Artist;
const invalid = () => new Error(t("Catalogue Aède invalide."));

/** Read the same projection for catalogue pages and direct links. */
export async function readCataloguePage<K extends Kind>(
  kind: K,
  source: SourceId,
  snapshot: Snapshot,
  query: Record<string, string>,
  offset: number,
  limit: number,
  request: (path: string, query: Record<string, string>) => Promise<unknown>,
): Promise<{ items: Row<K>[]; total: number }> {
  const raw = (await request(`/api/v1/presentation/${kind}`, {
    ...query,
    offset: String(offset),
    limit: String(limit),
  })) as {
    items: unknown[];
    total: number;
    scanned_at: number;
    catalog_revision: string;
    offset: number;
    limit: number;
  } | null;
  if (
    raw?.scanned_at !== snapshot.scannedAt ||
    raw.catalog_revision !== snapshot.catalogueOnDemand?.revision
  )
    throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
  if (
    !Array.isArray(raw.items) ||
    !Number.isSafeInteger(raw.total) ||
    raw.total < 0 ||
    raw.offset !== offset ||
    raw.limit !== limit ||
    raw.items.length !== Math.min(limit, Math.max(0, raw.total - offset))
  )
    throw invalid();
  const items = raw.items.map(
    (row) => (kind === "albums" ? parseAlbum(row) : parseArtist(row)) as Row<K>,
  );
  if (
    items.some(
      (row) =>
        !row.reference.startsWith(kind === "albums" ? "release:" : "artist:") ||
        referenceSource(row.reference) !== source,
    ) ||
    new Set(items.map((row) => row.reference)).size !== items.length
  )
    throw invalid();
  return { items, total: raw.total };
}

export function demandPage<K extends Kind>(
  kind: K,
  source: SourceId,
  session: AccountSession,
  snapshot: Snapshot,
  query: Record<string, string>,
  offset: number,
  limit: number,
) {
  return readCataloguePage(kind, source, snapshot, query, offset, limit, (path, query) =>
    requestAede(path, query, "GET", null, source, session),
  );
}
