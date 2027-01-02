import { missingAlbumArtist } from "./album-credit";
import { parseAlbum } from "./server";
import { referenceSource } from "./sources";
import { parseRetainedStation } from "../radio/favourites";
import { t } from "../i18n";
import type { Album, Artist } from "./types";
export interface PlayableSelection {
  radio?: import("../radio/directory").Station;
  video?: import("./album-video-model").QueuedVideo;
  reference: string;
  title: string;
  album: Album | null;
  artist: string;
  /** Catalogue or native duration. Omitted by legacy selections, null when explicitly unknown. */
  durationMs?: number | null;
  number: number;
  albumTotal: number;
}
/** Resolve server-ordered stable references without guessing missing editions or positions. */
export function playbackSelection(
  value: unknown,
  albums: readonly Album[],
  artists: readonly Artist[],
): PlayableSelection[] {
  if (!value || typeof value !== "object") throw new Error(t("Sélection Aède invalide."));
  const rows = (value as { items?: unknown }).items;
  if (!Array.isArray(rows) || !rows.length || rows.length > 4096)
    throw new Error(t("Sélection vide ou supérieure à 4096 pistes."));
  const releases = new Map(albums.map((a) => [a.reference, a]));
  const artistNames = new Map<string, string>();
  for (const artist of artists)
    if (!artistNames.has(artist.reference)) artistNames.set(artist.reference, artist.name);
  return rows.map((value) => {
    if (!value || typeof value !== "object") throw new Error(t("Piste Aède invalide."));
    const r = value as Record<string, unknown>;
    if (r.radio !== undefined) {
      const station = parseRetainedStation(r.radio);
      if (
        typeof r.reference !== "string" ||
        !/^radio:@phemios\/(local|server)\//.test(r.reference) ||
        !r.reference.endsWith("/" + station.uuid)
      )
        throw Error(t("Sélection Aède invalide."));
      return {
        radio: station,
        reference: r.reference,
        title: station.name,
        album: null,
        artist: t("Radio en direct"),
        number: 1,
        albumTotal: 1,
      };
    }
    const projected = r.album as { reference?: unknown; artist_name?: unknown } | undefined;
    const album =
      r.release === null
        ? null
        : (releases.get(String(r.release)) ??
          (typeof r.release === "string" &&
          r.release.startsWith("release:") &&
          projected?.reference === r.release &&
          typeof r.reference === "string" &&
          referenceSource(r.release) === referenceSource(r.reference)
            ? parseAlbum(projected)
            : undefined));
    if (
      album === undefined ||
      typeof r.reference !== "string" ||
      !r.reference.startsWith("track:") ||
      typeof r.title !== "string" ||
      !Number.isSafeInteger(r.number) ||
      !Number.isSafeInteger(r.album_total) ||
      Number(r.number) < 1 ||
      Number(r.number) > Number(r.album_total)
    )
      throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
    const duration = r.duration_ms;
    return {
      reference: r.reference,
      title: r.title,
      ...(duration === null ||
      (typeof duration === "number" && Number.isSafeInteger(duration) && duration >= 0)
        ? { durationMs: duration }
        : {}),
      album,
      artist:
        artistNames.get(album?.artist ?? "") ??
        (album &&
        projected?.reference === album.reference &&
        typeof projected?.artist_name === "string"
          ? projected.artist_name
          : undefined) ??
        (album ? missingAlbumArtist(album) : t("Piste sans album")),
      number: Number(r.number),
      albumTotal: Number(r.album_total),
    };
  });
}

/** Track additions admit exactly one matching identity; album/artist and explicit lists retain their order. */
export function queueAdditionSelection(
  value: unknown,
  albums: readonly Album[],
  artists: readonly Artist[],
  reference?: string,
): PlayableSelection[] {
  const rows = playbackSelection(value, albums, artists);
  if (!reference?.startsWith("track:")) return rows;
  const matching = rows.filter((row) => row.reference === reference);
  if (matching.length !== 1)
    throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
  return matching;
}
