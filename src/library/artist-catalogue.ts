import { belongsToArtist } from "./filtering";
import type { Artist, Album } from "./types";
import type { MissingAlbum } from "./missing";
import type { ReleaseCategory } from "./release-types";
/** Principal discography and credited appearances remain distinct; people without principal editions show their credits first. */
export function artistCatalogue(artist: Artist, albums: readonly Album[]) {
  const principal = albums.filter((album) => album.artist === artist.reference);
  const appearances = albums.filter(
    (album) => album.artist !== artist.reference && belongsToArtist(album, artist),
  );
  return {
    principal,
    appearances,
    featured: principal.length ? principal : appearances,
    credited: !principal.length,
  };
}

/** Publication filters select owned editions; missing claims retain their separate preference. */
export function artistDiscography(
  artist: Artist,
  albums: readonly Album[],
  missing: readonly MissingAlbum[],
  showMissingAlbums: boolean,
  category?: ReleaseCategory,
) {
  const catalogue = artistCatalogue(artist, albums);
  const showMissing = showMissingAlbums && !catalogue.credited;
  return {
    ...catalogue,
    selected: catalogue.featured.filter(
      (album) => !category || (album.releaseCategory ?? "unknown") === category,
    ),
    showMissing,
    missing: showMissing
      ? missing.filter((row) => !row.set_aside && row.artist === artist.reference)
      : [],
  };
}
