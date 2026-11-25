import { parseAlbum, type AccountSession } from "./server";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { parseLabelDetail } from "./labels";
import { referenceSource } from "./sources";
/** Admit only the edition's explicit, bounded, same-origin label associations. */
export function albumLabelReferences(raw: unknown, reference: string): string[] {
  const row = raw as { reference?: unknown; labels?: unknown };
  if (
    !row ||
    row.reference !== reference ||
    !Array.isArray(row.labels) ||
    row.labels.length > 64 ||
    row.labels.some(
      (value) =>
        typeof value !== "string" ||
        !value.startsWith("label:") ||
        referenceSource(value) !== referenceSource(reference),
    ) ||
    new Set(row.labels).size !== row.labels.length
  )
    throw new Error(t("Label Aède invalide."));
  return row.labels as string[];
}
/** Navigation detail uses album_artist and track references, unlike a presentation album row. */
export function albumFromDetail(raw: unknown, reference: string) {
  const row = raw as Record<string, unknown> | null;
  const tracks = row?.tracks;
  if (
    row?.kind !== "release" ||
    row.reference !== reference ||
    !Array.isArray(tracks) ||
    tracks.length > 4096 ||
    tracks.some(
      (track) =>
        typeof track !== "string" ||
        !track.startsWith("track:") ||
        referenceSource(track) !== referenceSource(reference),
    ) ||
    new Set(tracks).size !== tracks.length ||
    (row.album_artist !== null &&
      (typeof row.album_artist !== "string" ||
        !row.album_artist.startsWith("artist:") ||
        referenceSource(row.album_artist) !== referenceSource(reference)))
  )
    throw Error(t("Album Aède invalide."));
  return parseAlbum({
    reference: row.reference,
    title: row.title,
    year: row.year,
    artist: row.album_artist,
    tags: [],
    track_count: tracks.length,
    cover: typeof row.cover_path === "string",
  });
}
type AlbumAdmission = { owner: AccountSession; current: () => boolean };

export function readAlbumDetail(reference: string, owner?: AccountSession) {
  return requestAede(
    "/api/v1/album",
    { ref: reference },
    "GET",
    null,
    referenceSource(reference),
    owner,
  );
}

/** Existing catalogue detail reads resolve display names; no external enrichment or raw-tag guesses. */
export async function albumLabels(reference: string, admission?: AlbumAdmission) {
  if (admission && !admission.current()) return [];
  return resolveAlbumLabels(
    await readAlbumDetail(reference, admission?.owner),
    reference,
    admission,
  );
}

export async function resolveAlbumLabels(
  raw: unknown,
  reference: string,
  admission?: AlbumAdmission,
) {
  if (admission && !admission.current()) return [];
  const result: { reference: string; name: string }[] = [];
  for (const ref of albumLabelReferences(raw, reference)) {
    if (admission && !admission.current()) return [];
    const raw = await requestAede(
      "/api/v1/label",
      { ref },
      "GET",
      null,
      referenceSource(reference),
      admission?.owner,
    );
    if (admission && !admission.current()) return [];
    const label = parseLabelDetail(raw, ref);
    if (!label.releases.includes(reference)) throw new Error(t("Label Aède invalide."));
    result.push({ reference: label.reference, name: label.name });
  }
  return result;
}
