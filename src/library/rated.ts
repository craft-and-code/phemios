import { quoteQuery } from "./advanced-search";
import type { Album } from "./types";
import type { Annotation } from "./server";
/** Ratings belong only to their explicitly annotated entity. */
export function albumRating(
  album: Album,
  annotations: Readonly<Record<string, Annotation | undefined>>,
): number {
  return annotations[album.reference]?.rating ?? 0;
}
/** Select only editions with their own rating. */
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
