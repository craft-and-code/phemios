import { initialIndex, matchesAlphabet, normalizeName } from "./filtering";
import type { CatalogTrack, TrackHistogram } from "./track-page";
import type { Filters, Album } from "./types";
/** Dynamic criteria keep track membership on Aède instead of expanding matching albums. */
export function trackBrowseFilter(filters: Filters, reverse = false): string {
  return JSON.stringify({
    view: "tracks",
    mode: filters.mode,
    years: filters.years,
    alphabet: filters.alphabet,
    includeUnknownYear: filters.includeUnknownYear,
    query: filters.query,
    reverse,
  });
}
export function trackCollectionExpression(filters: Filters, reverse = false): string {
  return `browse-v1:${trackBrowseFilter(filters, reverse)}`;
}
/** Offline projections use only retained titles and edition years; unknown facts remain explicit. */
export function trackBrowseRows(
  tracks: readonly CatalogTrack[],
  albums: readonly Pick<Album, "reference" | "year">[],
  filters: Filters,
) {
  const years = new Map(albums.map((album) => [album.reference, album.year]));
  const term = normalizeName(filters.query);
  return tracks.filter((track) => {
    const year = years.get(track.release ?? "") ?? null;
    return (
      matchesAlphabet(track.title, filters) &&
      (!["years", "both"].includes(filters.mode) ||
        (year === null
          ? filters.includeUnknownYear
          : year >= filters.years[0] && year <= filters.years[1])) &&
      (!term ||
        [track.title, track.album_title ?? ""].some((value) => normalizeName(value).includes(term)))
    );
  });
}
export function createCachedTrackPages(
  tracks: readonly CatalogTrack[],
  albums: readonly Pick<Album, "reference" | "year">[],
  filters: Filters,
  reverse: boolean,
) {
  const rows = trackBrowseRows(tracks, albums, filters);
  if (reverse) rows.reverse();
  return (offset: number) => ({ items: rows.slice(offset, offset + 50), total: rows.length });
}

/** Use visible source projections only when the engine does not provide authoritative bins. */
export function cachedTrackHistogram(
  tracks: readonly CatalogTrack[],
  albums: readonly Pick<Album, "reference" | "year">[],
  filters: Filters,
): TrackHistogram {
  const years = new Map<number, number>(),
    alphabet = new Map<number, number>(),
    dated = new Map(albums.map((album) => [album.reference, album.year]));
  function count(bins: Map<number, number>, value: number) {
    bins.set(value, (bins.get(value) ?? 0) + 1);
  }
  for (const row of trackBrowseRows(tracks, albums, {
    ...filters,
    mode: ["alphabet", "both"].includes(filters.mode) ? "alphabet" : "none",
  })) {
    const year = dated.get(row.release ?? "");
    if (year != null) count(years, year);
  }
  for (const row of trackBrowseRows(tracks, albums, {
    ...filters,
    mode: ["years", "both"].includes(filters.mode) ? "years" : "none",
  }))
    count(alphabet, initialIndex(row.title));
  const bins = (values: Map<number, number>) =>
    [...values].map(([value, count]) => ({ value, count }));
  return { years: bins(years), alphabet: bins(alphabet) };
}

export function mergeTrackHistograms(sources: readonly TrackHistogram[]): TrackHistogram {
  function merge(key: keyof TrackHistogram) {
    const counts = new Map<number, number>();
    for (const bins of sources) {
      for (const { value, count } of bins[key]) counts.set(value, (counts.get(value) ?? 0) + count);
    }
    return [...counts].sort(([a], [b]) => a - b).map(([value, count]) => ({ value, count }));
  }
  return { years: merge("years"), alphabet: merge("alphabet") };
}
