import { quoteQuery } from "./advanced-search";
import type { Album } from "./types";
import type { Annotation } from "./server";
/** Favourite artists contribute owned principal discography, not every supporting credit. */
export function favouriteAlbums(
  albums: readonly Album[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
): Album[] {
  return albums.filter(
    (album) =>
      annotations[album.reference]?.loved ||
      (album.artist !== null && annotations[album.artist]?.loved),
  );
}

/** Only the artist's own favourite annotation selects its identity. */
export function favouriteArtists<T extends { reference: string }>(
  artists: readonly T[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
): T[] {
  return artists.filter((artist) => annotations[artist.reference]?.loved === true);
}
/** Track-only scope avoids expanding an artist or album heart into every track. */
export function favouriteTrackExpression(query: string): string {
  return `track.loved:true${query.trim() ? ` ${quoteQuery(query.trim())}` : ""}`;
}
