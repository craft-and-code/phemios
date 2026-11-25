import { t } from "../i18n";
import { parseArtistDiscography } from "./artist-discography-read";
import { parseArtistRelations } from "./catalogue-relations";
import { parseAnnotationResponse } from "./annotation-loading";
import { parseMissing, type MissingAlbum } from "./missing";
import { referenceSource } from "./sources";
import type { Snapshot } from "./server";
import type { Artist, Album } from "./types";
import type { ArtistReport } from "./artist-report";

/** Reads all edition windows under the same catalogue revision, ignoring the view's filters and paging. */
export async function readArtistReport(
  artist: Artist,
  snapshot: Snapshot,
  request: (path: string, query: Record<string, string>) => Promise<unknown>,
  current: () => boolean,
): Promise<ArtistReport> {
  const check = () => {
    if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
  };
  const read = async (path: string, query: Record<string, string> = {}) => {
    check();
    const value = await request(path, query);
    check();
    return value;
  };
  const status = (await read("/api/v1/status")) as { capabilities?: string[] };
  const capabilities = status?.capabilities ?? [];
  if (
    ![
      "artist_discography_categories_v1",
      "artist_discography_edition_layout_v1",
      "missing_studio_albums",
      "music_relations_v1",
    ].every((capability) => capabilities.includes(capability))
  )
    throw Error(
      t("Mettez à jour et redémarrez Aède pour exporter la fiche complète de l’artiste."),
    );
  const full = capabilities.includes("artist_full_relations_v1");
  const detail = await read("/api/v1/artist", {
    ref: artist.reference,
    ...(full ? { full_relations: "true" } : {}),
  });
  if (full && (detail as { relations_complete?: unknown })?.relations_complete !== true)
    throw Error(t("Relations musicales Aède invalides."));
  const relations = parseArtistRelations(detail, artist.reference, full);
  if (!relations.memberships || !relations.credit_contributions)
    throw Error(t("Relations musicales Aède invalides."));
  if (
    [
      relations.memberships,
      relations.credit_contributions?.tracks,
      relations.credit_contributions?.editions,
    ].some((page) => page && page.items.length !== page.total)
  )
    throw Error(
      t("Mettez à jour et redémarrez Aède pour exporter la fiche complète de l’artiste."),
    );
  const source = referenceSource(artist.reference),
    albums: Album[] = [],
    seen = new Set<string>();
  let total = 1,
    stamp = "";
  for (let offset = 0; offset < total; offset += 50) {
    const page = parseArtistDiscography(
      await read("/api/v1/presentation/albums", {
        artist: artist.reference,
        discography: "true",
        separate_editions: "true",
        offset: String(offset),
        contribution_offset: String(offset),
        limit: "50",
      }),
      source,
      snapshot,
      undefined,
      offset,
      offset,
    );
    const nextStamp = JSON.stringify([page.counts, page.principal, page.contributions.total]);
    if ((offset && stamp !== nextStamp) || page.selected.total + page.contributions.total > 4096)
      throw Error(
        t("Le catalogue a changé ou dépasse la limite de 4 096 éditions pour cet export."),
      );
    stamp = nextStamp;
    total = Math.max(page.selected.total, page.contributions.total);
    for (const row of [...page.selected.items, ...page.contributions.items]) {
      if (seen.has(row.reference)) throw Error(t("Pagination Aède invalide."));
      seen.add(row.reference);
      albums.push(row);
    }
  }
  const missing: MissingAlbum[] = [],
    missingKeys = new Set<string>();
  let missingTotal = 1,
    offset = 0;
  while (offset < missingTotal) {
    const page = (await read("/api/me/v1/missing", {
      offset: String(offset),
      limit: "200",
      include_set_aside: "true",
    })) as { items: unknown[]; total: number; scanned_at: number; offset: number; limit: number };
    if (
      !page ||
      !Array.isArray(page.items) ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      page.total > 10000 ||
      page.offset !== offset ||
      page.limit !== 200 ||
      page.scanned_at !== snapshot.scannedAt ||
      (offset > 0 && missingTotal !== page.total) ||
      page.items.length !== Math.min(200, Math.max(0, page.total - offset))
    )
      throw Error(t("Pagination Aède invalide."));
    missingTotal = page.total;
    for (const raw of page.items) {
      const row = parseMissing(raw),
        key = `${row.artist}:${row.release_group}`;
      if (referenceSource(row.artist) !== source || missingKeys.has(key))
        throw Error(t("Pagination Aède invalide."));
      missingKeys.add(key);
      if (row.artist === artist.reference) missing.push(row);
    }
    offset += page.items.length;
  }
  const annotation = parseAnnotationResponse(
    await read("/api/me/v1/annotation", { ref: artist.reference }),
    artist.reference,
  );
  // A final stamped read detects a publication which changed while private data was being collected.
  const final = parseArtistDiscography(
    await read("/api/v1/presentation/albums", {
      artist: artist.reference,
      discography: "true",
      separate_editions: "true",
      offset: "0",
      contribution_offset: "0",
      limit: "50",
    }),
    source,
    snapshot,
    undefined,
    0,
    0,
  );
  if (JSON.stringify([final.counts, final.principal, final.contributions.total]) !== stamp)
    throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
  check();
  return { artist, relations, albums, missing, annotation, generatedAt: Date.now() };
}
