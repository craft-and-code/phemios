import { compareAlbumTitles } from "./filtering";
import { compareAlbumDates } from "./album-date-order";
import type { Album, Artist } from "./types";
import type { ArtistView } from "./tool-preferences";

export const artistAlbumOrders = [
  "automatic",
  "newest",
  "oldest",
  "recently-added",
  "top-rated",
  "favourites",
  "random",
  "least-listened",
] as const;
export type ArtistAlbumOrder = (typeof artistAlbumOrders)[number];
/** Only principal releases form artist previews, matching chronological discography playback. */
export function artistDiscography(artist: Pick<Artist, "reference">, related: readonly Album[]) {
  return related
    .filter((album) => album.artist === artist.reference)
    .sort(
      (a, b) =>
        (a.year ?? Infinity) - (b.year ?? Infinity) ||
        compareAlbumTitles(a.title, b.title) ||
        a.reference.localeCompare(b.reference),
    );
}
/** Read the artist's page windows, not the albums incidentally remembered by other views. */
export async function readArtistPreviewAlbums(
  reference: string,
  size: number,
  page: (offset: number, limit: number) => Promise<{ items: Album[]; total: number }>,
  current: () => boolean,
) {
  const related: Album[] = [];
  for (let offset = 0; current(); offset += size) {
    const { items, total } = await page(offset, size);
    if (!current()) return;
    related.push(...items.filter((album) => album.artist === reference));
    if (offset + size >= total) return artistDiscography({ reference }, related);
  }
}

/** Rank the current owner's known opinions, never adding missing releases or shared ratings. */
export function featuredArtistAlbums(albums: readonly Album[]): Album[] {
  const hasRatings = albums.some((album) => (album.rating ?? 0) > 0);
  const favourites = (a: Album, b: Album) => Number(!!b.favourite) - Number(!!a.favourite);
  const covers = (a: Album, b: Album) => Number(!!b.cover) - Number(!!a.cover);
  return [...albums]
    .sort(
      (a, b) =>
        (b.rating ?? 0) - (a.rating ?? 0) ||
        (hasRatings ? favourites(a, b) || covers(a, b) : covers(a, b) || favourites(a, b)) ||
        (a.year ?? Infinity) - (b.year ?? Infinity) ||
        compareAlbumTitles(a.title, b.title) ||
        a.reference.localeCompare(b.reference),
    )
    .slice(0, 2);
}

function shuffleRank(reference: string, seed: number) {
  let rank = seed ^ 2166136261;
  for (let index = 0; index < reference.length; index++)
    rank = Math.imul(rank ^ reference.charCodeAt(index), 16777619);
  return rank >>> 0;
}

/** Rank the same eligible editions in both artist views, keeping their respective cover counts. */
export function artistAlbumPreviews(
  albums: readonly Album[],
  options: {
    view: ArtistView;
    order: ArtistAlbumOrder;
    locale: string;
    seed: number;
    visits?: (album: Album) => number | undefined;
  },
): Album[] {
  const { view, order, locale, seed, visits } = options;
  const limit = view === "discography" ? 2 : 3;
  if (order === "automatic")
    return view === "discography" ? featuredArtistAlbums(albums) : albums.slice(0, limit);
  const latest = (a: Album, b: Album) => compareAlbumDates(a, b, true, locale);
  const stars = (a: Album, b: Album) => (b.rating ?? 0) - (a.rating ?? 0);
  const favourites = (a: Album, b: Album) => Number(!!b.favourite) - Number(!!a.favourite);
  const added = (album: Album) => album.addedAt ?? -Infinity;
  const listens = (album: Album) => visits?.(album) ?? Infinity;
  const criteria: Record<Exclude<ArtistAlbumOrder, "automatic">, typeof latest> = {
    newest: latest,
    oldest: (a, b) => compareAlbumDates(a, b, false, locale),
    "recently-added": (a, b) => added(b) - added(a),
    "top-rated": (a, b) => stars(a, b) || favourites(a, b),
    favourites: (a, b) => favourites(a, b) || stars(a, b),
    random: (a, b) => shuffleRank(a.reference, seed) - shuffleRank(b.reference, seed),
    "least-listened": (a, b) => listens(a) - listens(b),
  };
  const selected = [...albums]
    .sort((a, b) => criteria[order](a, b) || latest(a, b))
    .slice(0, limit);
  // Keep the latest releases at the right edge of the editorial row after selection.
  return view === "editorial" && order === "newest" ? selected.reverse() : selected;
}

/** Use one display preference for both loading and selecting the primary artwork. */
export function artistPresentationKinds(view: ArtistView) {
  return view === "editorial"
    ? (["background", "portrait", "banner"] as const)
    : (["portrait", "background", "banner"] as const);
}

/** Read only resident art; source selection never performs enrichment or changes asset bytes. */
export function artistPresentationImage(
  view: ArtistView,
  read: (kind: "portrait" | "background" | "banner") => string | undefined,
) {
  const [first, second, fallback] = artistPresentationKinds(view);
  return read(first) ?? read(second) ?? read(fallback);
}

/** Artist thumbnails use the resident background only when the portrait is absent. */
export function artistThumbnailImage(
  read: (kind: "portrait" | "background") => string | undefined,
) {
  return read("portrait") ?? read("background");
}
