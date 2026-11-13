import type { Annotation } from "./server";
import type { Artist } from "./types";

/** Personal tags, notes and evaluations remain searchable in artist views. */
export function annotateArtist(artist: Artist, personal: Annotation | undefined): Artist {
  return personal
    ? {
        ...artist,
        searchFields: [
          ...(artist.searchFields ?? []),
          ...personal.tags,
          personal.note ?? "",
          personal.rating ? String(personal.rating) : "",
          personal.loved ? "favori" : "",
        ],
      }
    : artist;
}
