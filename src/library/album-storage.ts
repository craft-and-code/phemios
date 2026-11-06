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
