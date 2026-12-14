import { t } from "../i18n";
import { parseAlbumFormats, type AlbumAudioFormat } from "./album-format";
import type { Track } from "./server";
export interface CatalogTrack extends Track {
  release: string | null;
  album_title: string | null;
  album?: { reference: string; track_count: number; year?: number | null };
  audio_format?: AlbumAudioFormat;
  disc_no: number | null;
  track_no: number | null;
  album_position: number | null;
  spectrum_available: boolean;
}
export const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(t("Piste Aède invalide."));
  return v as Record<string, unknown>;
};
const nonnegative = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const ordinal = (v: unknown) => v === null || (nonnegative(v) && v <= 0xffffffff);
export interface TrackHistogram {
  years: { value: number; count: number }[];
  alphabet: { value: number; count: number }[];
}

export function parseHistogram(value: unknown): TrackHistogram {
  const input = record(value);
  function bins(rows: unknown, max: number) {
    if (!Array.isArray(rows)) throw new Error(t("Page de pistes Aède incomplète ou modifiée."));
    const seen = new Set<number>();
    return rows.map((row) => {
      const { value, count } = record(row);
      if (
        !nonnegative(value) ||
        value > max ||
        !nonnegative(count) ||
        count === 0 ||
        seen.has(value)
      )
        throw new Error(t("Page de pistes Aède incomplète ou modifiée."));
      seen.add(value);
      return { value, count };
    });
  }
  return { years: bins(input.years, 0xffffffff), alphabet: bins(input.alphabet, 26) };
}
/** Validate server windows and stable track identities, including tracks outside any release. */
export function parseTrackPage(value: unknown, offset: number) {
  const p = record(value);
  if (
    !nonnegative(p.total) ||
    !nonnegative(p.scanned_at) ||
    p.offset !== offset ||
    p.limit !== 50 ||
    (p.tracks_revision !== undefined &&
      (typeof p.tracks_revision !== "string" || !/^\d{1,20}$/.test(p.tracks_revision))) ||
    (p.result_revision !== undefined &&
      (typeof p.result_revision !== "string" || !/^[0-9a-f]{16}$/.test(p.result_revision))) ||
    !Array.isArray(p.items) ||
    p.items.length !== Math.max(0, Math.min(50, p.total - offset))
  )
    throw new Error(t("Page de pistes Aède incomplète ou modifiée."));
  const items = p.items.map(parseCatalogTrack);
  if (new Set(items.map((r) => r.reference)).size !== items.length)
    throw new Error(t("Pistes Aède dupliquées."));
  return {
    items,
    total: p.total,
    scannedAt: p.scanned_at,
    revision: p.tracks_revision,
    resultRevision: p.result_revision,
    histogram: p.histogram === undefined ? undefined : parseHistogram(p.histogram),
  };
}
/** Shared lightweight row validation; full analysis payloads are fetched separately. */
export function parseCatalogTrack(value: unknown): CatalogTrack {
  const r = record(value);
  if (
    typeof r.reference !== "string" ||
    !/^track:.+/.test(r.reference) ||
    typeof r.title !== "string" ||
    !(r.release === null || (typeof r.release === "string" && /^release:.+/.test(r.release))) ||
    !(r.album_title === null || typeof r.album_title === "string") ||
    !ordinal(r.disc_no) ||
    !ordinal(r.track_no) ||
    !(r.album_position === null || (nonnegative(r.album_position) && r.album_position > 0)) ||
    !(r.duration_ms === null || nonnegative(r.duration_ms)) ||
    typeof r.analysis_available !== "boolean" ||
    (r.lyrics_available !== undefined && typeof r.lyrics_available !== "boolean") ||
    (r.lyrics_synced != null && typeof r.lyrics_synced !== "boolean") ||
    typeof r.spectrum_available !== "boolean"
  )
    throw new Error(t("Piste Aède invalide ; mettez à jour puis redémarrez le serveur."));
  const album = r.album == null ? undefined : record(r.album);
  if (
    album &&
    (album.reference !== r.release ||
      typeof r.release !== "string" ||
      !nonnegative(album.track_count) ||
      album.track_count < 1 ||
      (album.year !== undefined && !ordinal(album.year)))
  )
    throw Error(t("Piste Aède invalide."));
  const audioFormat =
    r.audio_format === undefined ? undefined : parseAlbumFormats([r.audio_format])[0];
  return {
    ...(album ? { album: album as NonNullable<CatalogTrack["album"]> } : {}),
    ...(audioFormat ? { audio_format: audioFormat } : {}),
    reference: r.reference,
    title: r.title,
    release: r.release as string | null,
    album_title: r.album_title as string | null,
    disc_no: r.disc_no as number | null,
    track_no: r.track_no as number | null,
    album_position: r.album_position as number | null,
    duration_ms: r.duration_ms as number | null,
    analysis_available: r.analysis_available,
    spectrum_available: r.spectrum_available,
    ...(r.lyrics_available === undefined
      ? {}
      : { lyrics_available: r.lyrics_available as boolean }),
    ...(r.lyrics_synced === undefined ? {} : { lyrics_synced: r.lyrics_synced as boolean | null }),
    analyses: [],
  };
}
