import { t } from "../i18n";
import { parseAlbum, parseArtist, type Snapshot } from "./server";
import { referenceSource, type SourceId } from "./sources";
import type { Album, Artist } from "./types";
import { parseHistogram, type TrackHistogram } from "./track-page";

export type Kind = "albums" | "artists";
export type CatalogueRow<K extends Kind> = K extends "albums" ? Album : Artist;
export interface CatalogueLandmark {
  letter: string;
  offset: number;
  count: number;
}
export interface BrowseOrder {
  initial: string;
  name: string;
  title?: string;
}
const validInitial = (value: unknown): value is string =>
  typeof value === "string" && /^[#A-Z]$/.test(value);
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
): Promise<{
  items: CatalogueRow<K>[];
  total: number;
  alphabet?: CatalogueLandmark[];
  histogram?: TrackHistogram;
  browse: Map<string, BrowseOrder>;
}> {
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
    alphabet?: unknown;
    histogram?: unknown;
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
    (row) => (kind === "albums" ? parseAlbum(row) : parseArtist(row)) as CatalogueRow<K>,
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
  let alphabet: CatalogueLandmark[] | undefined;
  if (query.alphabet === "true") {
    if (!Array.isArray(raw.alphabet) || raw.alphabet.length > 27) throw invalid();
    alphabet = raw.alphabet.map((value: Partial<CatalogueLandmark> | null) => {
      if (
        !value ||
        !validInitial(value.letter) ||
        typeof value.offset !== "number" ||
        !Number.isSafeInteger(value.offset) ||
        value.offset < 0 ||
        value.offset >= raw.total ||
        typeof value.count !== "number" ||
        !Number.isSafeInteger(value.count) ||
        value.count <= 0 ||
        value.count > raw.total - value.offset
      )
        throw invalid();
      return { letter: value.letter, offset: value.offset, count: value.count };
    });
    if (
      alphabet.reduce((sum, item) => sum + item.count, 0) !== raw.total ||
      new Set(alphabet.map((item) => item.letter)).size !== alphabet.length ||
      new Set(alphabet.map((item) => item.offset)).size !== alphabet.length
    )
      throw invalid();
  }
  const browse = new Map<string, BrowseOrder>();
  raw.items.forEach((value, index) => {
    const row = value as Record<string, unknown>;
    if (row.browse_initial === undefined && row.browse_sort_name === undefined && !alphabet) return;
    if (
      !validInitial(row.browse_initial) ||
      typeof row.browse_sort_name !== "string" ||
      (row.browse_sort_title !== undefined && typeof row.browse_sort_title !== "string")
    )
      throw invalid();
    browse.set(items[index]!.reference, {
      initial: row.browse_initial,
      name: row.browse_sort_name,
      ...(row.browse_sort_title === undefined ? {} : { title: row.browse_sort_title }),
    });
  });
  return {
    items,
    total: raw.total,
    browse,
    ...(alphabet ? { alphabet } : {}),
    ...(query.histogram === "true" ? { histogram: parseHistogram(raw.histogram) } : {}),
  };
}
