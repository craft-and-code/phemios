import { belongsToArtist } from "./filtering";
import type { Artist, Album } from "./types";
import type { MissingAlbum } from "./missing";
import type { ReleaseCategory } from "./release-types";
/** Keep principal editions, guest credits and compilations distinct without inventing credits. */
export function artistCatalogue(artist: Artist, albums: readonly Album[]) {
  const principal = albums.filter((album) => album.artist === artist.reference);
  const appearances = albums.filter(
    (album) => album.artist !== artist.reference && belongsToArtist(album, artist),
  );
  const isCompilation = (album: Album) =>
    album.compilation || album.releaseCategory === "compilation";
  const participations = appearances.filter((album) => !isCompilation(album));
  const credited = (artist.principalReleaseCount ?? principal.length) === 0;
  return {
    principal,
    appearances,
    participations,
    compilations: albums.filter((album) => belongsToArtist(album, artist) && isCompilation(album)),
    featured: (credited ? participations : principal).filter((album) => !isCompilation(album)),
    credited,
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
  const selected = catalogue.featured.filter(
    (album) => !category || (album.releaseCategory ?? "unknown") === category,
  );
  return {
    ...catalogue,
    selected,
    editions: catalogue.credited
      ? selected
      : selected.filter((album) => album.releaseCategory !== "live"),
    concerts: catalogue.credited
      ? []
      : selected.filter((album) => album.releaseCategory === "live"),
    showMissing,
    missing: showMissing
      ? missing.filter((row) => !row.set_aside && row.artist === artist.reference)
      : [],
  };
}
