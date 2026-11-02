import { quoteQuery } from "./advanced-search";
import type { Album } from "./types";
import type { Annotation } from "./server";
/** A supporting performer rating never changes the principal discography selection. */
export function albumRating(
  album: Album,
  annotations: Readonly<Record<string, Annotation | undefined>>,
): number {
  return Math.max(
    annotations[album.reference]?.rating ?? 0,
    album.artist ? (annotations[album.artist]?.rating ?? 0) : 0,
  );
}
/** Equivalent to favourites: direct album ratings or a rated principal artist, once per edition. */
export function ratedAlbums(
  albums: readonly Album[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
  minimum: number,
  maximum = 5,
): Album[] {
  return albums.filter((album) => {
    const rating = albumRating(album, annotations);
    return rating >= Math.max(1, minimum) && rating <= Math.min(5, maximum);
  });
}

/** Album cards expose rating provenance without relabelling the edition as an artist. */
export function albumRatingFromArtist(
  album: Album,
  annotations: Readonly<Record<string, Annotation | undefined>>,
): boolean {
  return (
    !!album.artist &&
    (annotations[album.artist]?.rating ?? 0) > (annotations[album.reference]?.rating ?? 0)
  );
}
/** Only an artist's own annotation selects the artist entry. */
export function ratedArtists<T extends { reference: string }>(
  artists: readonly T[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
  minimum: number,
  maximum = 5,
): T[] {
  return artists.filter((artist) => {
    const rating = annotations[artist.reference]?.rating;
    return rating != null && rating >= Math.max(1, minimum) && rating <= Math.min(5, maximum);
  });
}

/** Aède owns track-rating semantics; the global search field remains literal text. */
export function ratedTrackExpression(query: string, minimum: number, maximum: number): string {
  return `rating:>=${minimum} rating:<=${maximum}${query.trim() ? ` ${quoteQuery(query.trim())}` : ""}`;
}
