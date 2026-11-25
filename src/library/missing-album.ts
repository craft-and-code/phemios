import type { Album } from "./types";
import type { MissingAlbum } from "./missing";
/** Presentation-only filter projection; its identity can never be sent to album/playback routes. */
export function missingAlbum(row: MissingAlbum): Album {
  return {
    reference: `missing:${row.artist}:${row.release_group}`,
    artist: row.artist,
    title: row.title,
    year: row.year,
    compilation: false,
    tags: [],
  };
}
