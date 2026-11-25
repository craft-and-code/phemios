import { t } from "../i18n";
/** Engine-owned physical source sizes; a shared container is counted once by Aède. */
export interface AlbumStorage {
  total_bytes: number | null;
  discs: { disc: number | null; bytes: number | null }[];
}
export function parseAlbumStorage(raw: unknown): AlbumStorage | undefined {
  if (raw === undefined) return;
  const r = raw as AlbumStorage;
  const bytes = (v: unknown) => v === null || (Number.isSafeInteger(v) && Number(v) >= 0);
  if (!r || !bytes(r.total_bytes) || !Array.isArray(r.discs) || r.discs.length > 4096)
    throw Error(t("Taille d’album Aède invalide."));
  const seen = new Set<number | null>();
  for (const row of r.discs) {
    if (
      !row ||
      !bytes(row.bytes) ||
      !(
        row.disc === null ||
        (Number.isSafeInteger(row.disc) && row.disc > 0 && row.disc <= 0xffffffff)
      ) ||
      seen.has(row.disc)
    )
      throw Error(t("Taille d’album Aède invalide."));
    seen.add(row.disc);
  }
  return r;
}

/** Catalogue-local physical source identity, stable within the admitted track-page snapshot. */
export interface TrackSourceFile {
  id: number;
  bytes: number | null;
}
/** Legacy rows omit source details; malformed metadata never supplies invented file sizes. */
export function parseTrackSourceFile(raw: unknown): TrackSourceFile | undefined {
  if (raw === undefined) return;
  const row = raw as TrackSourceFile;
  if (
    !row ||
    !Number.isInteger(row.id) ||
    row.id < 0 ||
    row.id > 0xffffffff ||
    !(row.bytes === null || (Number.isSafeInteger(row.bytes) && row.bytes >= 0))
  )
    throw Error(t("Taille d’album Aède invalide."));
  return { id: row.id, bytes: row.bytes };
}
/** Retained tracks keep their entire physical source; shared images are never apportioned. */
export function includedSourceBytes(
  tracks: readonly { source_file?: TrackSourceFile }[],
): number | null {
  const sources = new Map<number, number>();
  let total = 0;
  for (const track of tracks) {
    const file = track.source_file;
    if (!file || file.bytes === null) return null;
    if (sources.has(file.id)) {
      if (sources.get(file.id) !== file.bytes) return null;
      continue;
    }
    sources.set(file.id, file.bytes);
    total += file.bytes;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}
