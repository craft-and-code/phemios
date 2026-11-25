import {
  parseAlbumStorage,
  parseTrackSourceFile,
  type AlbumStorage,
  type TrackSourceFile,
} from "./album-storage";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { Track, AccountSession } from "./server";
import { referenceSource } from "./sources";
export interface AlbumTrack extends Track {
  source_file?: TrackSourceFile;
  disc_no: number | null;
  track_no: number | null;
  album_position: number;
  analysis_available: boolean;
  /** Undefined for older engines; historical availability alone is not freshness. */
  analysis_current?: boolean;
  spectrum_available: boolean;
}
/** Unknown disc numbers do not establish a multi-disc release. */
export function hasMultipleDiscs(tracks: readonly Pick<AlbumTrack, "disc_no">[]): boolean {
  return (
    new Set(tracks.map((track) => track.disc_no).filter((disc) => disc !== null && disc > 0)).size >
    1
  );
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Page de pistes Aède invalide."));
  return value as Record<string, unknown>;
};
const ordinal = (value: unknown) =>
  value === null ||
  (Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 0xffffffff);
/** Fetch lightweight album-order pages; analyses are loaded only when explicitly expanded. */
export async function albumTrackDetails(
  reference: string,
  admission?: { owner: AccountSession; current: () => boolean },
  artist?: string,
): Promise<{ tracks: AlbumTrack[]; storage: AlbumStorage | undefined }> {
  if (artist) {
    if (!/^artist:.+/.test(artist) || referenceSource(artist) !== referenceSource(reference))
      throw new Error(t("Crédit Aède invalide."));
    if (admission && !admission.current()) return { tracks: [], storage: undefined };
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      referenceSource(reference),
      admission?.owner,
    );
    if (admission && !admission.current()) return { tracks: [], storage: undefined };
    if (!status.capabilities?.includes("artist_track_pages"))
      throw new Error(t("Mettez à jour puis redémarrez Aède pour afficher les pistes concernées."));
  }
  const tracks: AlbumTrack[] = [],
    seen = new Set<string>(),
    sourceSizes = new Map<number, number | null>();
  let storage: AlbumStorage | undefined;
  let storageStamp: string | undefined;
  let total: number | undefined, stamp: number | undefined;
  do {
    if (admission && !admission.current()) return { tracks: [], storage: undefined };
    const page = object(
      await requestAede(
        "/api/v1/presentation/tracks",
        {
          ref: reference,
          ...(artist ? { artist } : {}),
          offset: String(tracks.length),
          limit: "50",
        },
        "GET",
        null,
        referenceSource(reference),
        admission?.owner,
      ),
    );
    if (admission && !admission.current()) return { tracks: [], storage: undefined };
    const nextStorage = parseAlbumStorage(page.storage),
      nextStamp = JSON.stringify(nextStorage) ?? "";
    if (storageStamp !== undefined && storageStamp !== nextStamp)
      throw Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
    storage = nextStorage;
    storageStamp = nextStamp;
    if (
      !Number.isSafeInteger(page.total) ||
      Number(page.total) < 0 ||
      Number(page.total) > 4096 ||
      !Number.isSafeInteger(page.scanned_at) ||
      Number(page.scanned_at) < 0
    )
      throw new Error(t("Page de pistes invalide ou album supérieur à 4096 pistes."));
    if (
      (total !== undefined && total !== page.total) ||
      (stamp !== undefined && stamp !== page.scanned_at)
    )
      throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
    total = Number(page.total);
    stamp = Number(page.scanned_at);
    if (
      page.offset !== tracks.length ||
      !Array.isArray(page.items) ||
      page.items.length !== Math.min(50, total - tracks.length)
    )
      throw new Error(t("Page de pistes incomplète."));
    for (const value of page.items) {
      const row = object(value);
      if (!("disc_no" in row) || !("track_no" in row) || !("album_position" in row))
        throw new Error(
          t("Mettez à jour puis redémarrez Aède pour afficher les disques de cet album."),
        );
      if (
        typeof row.reference !== "string" ||
        !row.reference.startsWith("track:") ||
        seen.has(row.reference) ||
        typeof row.title !== "string" ||
        !ordinal(row.disc_no) ||
        !ordinal(row.track_no) ||
        (artist
          ? row.release !== reference ||
            !Number.isSafeInteger(row.album_position) ||
            Number(row.album_position) <= (tracks.at(-1)?.album_position ?? 0) ||
            Number(row.album_position) > 4096
          : row.album_position !== tracks.length + 1) ||
        (row.duration_ms !== null &&
          (!Number.isSafeInteger(row.duration_ms) || Number(row.duration_ms) < 0)) ||
        typeof row.analysis_available !== "boolean" ||
        (row.analysis_current !== undefined && typeof row.analysis_current !== "boolean") ||
        (row.lyrics_available !== undefined && typeof row.lyrics_available !== "boolean") ||
        (row.lyrics_synced != null && typeof row.lyrics_synced !== "boolean") ||
        typeof row.spectrum_available !== "boolean"
      )
        throw new Error(t("Position ou piste Aède invalide ; resynchronisez la bibliothèque."));
      const sourceFile = parseTrackSourceFile(row.source_file);
      if (sourceFile) {
        if (sourceSizes.has(sourceFile.id) && sourceSizes.get(sourceFile.id) !== sourceFile.bytes)
          throw Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
        sourceSizes.set(sourceFile.id, sourceFile.bytes);
      }
      seen.add(row.reference);
      tracks.push({
        ...(sourceFile ? { source_file: sourceFile } : {}),
        reference: row.reference,
        title: row.title,
        disc_no: row.disc_no as number | null,
        track_no: row.track_no as number | null,
        album_position: Number(row.album_position),
        duration_ms: row.duration_ms as number | null,
        analysis_available: row.analysis_available,
        ...(row.analysis_current === undefined
          ? {}
          : { analysis_current: row.analysis_current as boolean }),
        spectrum_available: row.spectrum_available,
        ...(row.lyrics_available === undefined
          ? {}
          : { lyrics_available: row.lyrics_available as boolean }),
        ...(row.lyrics_synced === undefined
          ? {}
          : { lyrics_synced: row.lyrics_synced as boolean | null }),
        analyses: [],
      });
    }
  } while (tracks.length < total);
  return { tracks, storage };
}
/** Preserve server queue order and absolute play indices, including identical titles on different CDs. */
export function discGroups(tracks: readonly AlbumTrack[]) {
  const groups: {
    disc: number | null;
    tracks: { track: AlbumTrack; index: number; number: number }[];
  }[] = [];
  tracks.forEach((track, index) => {
    const disc = track.disc_no !== null && track.disc_no > 0 ? track.disc_no : null;
    let group = groups[groups.length - 1];
    if (!group || group.disc !== disc) {
      group = { disc, tracks: [] };
      groups.push(group);
    }
    group.tracks.push({ track, index, number: track.track_no ?? group.tracks.length + 1 });
  });
  return groups;
}

/** Existing callers need only ordered tracks; album detail also consumes the same read's storage projection. */
export async function albumTracks(
  reference: string,
  admission?: { owner: AccountSession; current: () => boolean },
  artist?: string,
): Promise<AlbumTrack[]> {
  return (await albumTrackDetails(reference, admission, artist)).tracks;
}
