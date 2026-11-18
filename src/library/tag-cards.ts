import { audioMetadataLine, parseAlbumFormats } from "./album-format";
import { parseLabelDetail } from "./labels";
import { t } from "../i18n";
import type { Album, Artist } from "./types";
export interface TagCard {
  reference: string;
  label: string;
  kind: "artist" | "album" | "track" | "label";
  logo?: boolean | undefined;
  cover: string | null;
  audioFormat?: string;
}
/** Uniform cards keep directly tagged targets distinct, including contributor-only artists. */
export function cachedTagCard(
  reference: string,
  artists: readonly Artist[],
  albums: readonly Album[],
): TagCard | undefined {
  const artist = artists.find((row) => row.reference === reference);
  if (artist)
    return {
      reference,
      label: artist.name,
      kind: "artist",
      cover: albums.find((album) => album.artist === reference)?.reference ?? null,
    };
  const album = albums.find((row) => row.reference === reference);
  if (album)
    return {
      reference,
      label: album.title,
      kind: "album",
      cover: reference,
      audioFormat: audioMetadataLine(album.year, album.audioFormats),
    };
  return undefined;
}
/** A missing cached target is resolved by its exact owner-qualified identity, never hidden or inferred. */
export function parseTagCard(value: unknown, reference: string): TagCard {
  if (reference.startsWith("label:")) {
    const label = parseLabelDetail(value, reference);
    return { reference, label: label.name, kind: "label", cover: null, logo: label.logo };
  }
  const row = value as Record<string, unknown>;
  const kind = reference.startsWith("artist:")
    ? "artist"
    : reference.startsWith("release:")
      ? "album"
      : reference.startsWith("track:")
        ? "track"
        : undefined;
  if (
    !row ||
    typeof row !== "object" ||
    row.reference !== reference ||
    !kind ||
    typeof (row.name ?? row.title) !== "string"
  )
    throw new Error(t("Élément tagué indisponible."));
  const formats =
    kind === "track" && row.properties
      ? parseAlbumFormats([row.properties]).filter(
          (row) => row.container || row.codec || row.sample_rate || row.bit_depth,
        )
      : undefined;
  return {
    reference,
    label: String(row.name ?? row.title),
    audioFormat: audioMetadataLine(kind === "track" ? row.album_year : row.year, formats),
    kind,
    cover:
      kind === "album"
        ? reference
        : kind === "track" && typeof row.release === "string"
          ? row.release
          : null,
  };
}
