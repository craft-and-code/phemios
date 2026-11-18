import type { Album, Artist, Filters } from "./types";
import { referenceSource, type SourceId } from "./sources";
import { t } from "../i18n";
import { compareAlbumTitles } from "./filtering";
/** A collection belongs to one source, and keeps original stable composer identities. */
export function composerExpression(filters: Filters, source: SourceId): string {
  const composers = (filters.composers ?? []).map((reference) => {
    const match = /^artist:(?:@phemios\/(?:local|server)\/)?(.+)$/.exec(reference);
    if (!match || match[1]!.startsWith("@phemios/") || referenceSource(reference) !== source)
      throw new Error(
        t("Sélectionnez les compositeurs d’une seule bibliothèque pour créer une collection."),
      );
    return `artist:${match[1]}`;
  });
  const { recentOnly: _recentOnly, ...criteria } = filters;
  return `browse-v1:${JSON.stringify({ ...criteria, composers, view: "composers" })}`;
}

function composerNamesByAlbum(
  albums: readonly Album[],
  artists: readonly Artist[],
  selected: readonly string[],
  keepUnknown: boolean,
) {
  const names = new Map(artists.map((artist) => [artist.reference, artist.name]));
  const filter = new Set(selected);
  return albums.map((album) => {
    const credits = (album.composers ?? [])
      .filter((reference) => !filter.size || filter.has(reference))
      .map(
        (reference) =>
          album.composerNames?.[reference] ??
          names.get(reference) ??
          (keepUnknown ? reference : ""),
      )
      .sort((a, b) => a.localeCompare(b));
    return { reference: album.reference, credits };
  });
}

/** Show published composer names, including credits whose artist card has not loaded. */
export function composerAlbumCredits(
  albums: readonly Album[],
  artists: readonly Artist[],
  selected: readonly string[] = [],
): ReadonlyMap<string, string> {
  return new Map(
    composerNamesByAlbum(albums, artists, selected, false).map(({ reference, credits }) => [
      reference,
      [...new Set(credits.filter(Boolean))].join(" · "),
    ]),
  );
}

/** The same primary credited name orders albums, identifies their alphabet landmark and labels the front cover. */
export function composerAlbumNames(
  albums: readonly Album[],
  artists: readonly Artist[],
  selected: readonly string[] = [],
): ReadonlyMap<string, string> {
  return new Map(
    composerNamesByAlbum(albums, artists, selected, true).map(({ reference, credits }) => [
      reference,
      credits[0] ?? "",
    ]),
  );
}
/** The first selected credited name orders editions; titles break ties deterministically. */
export function composerAlbumOrder(
  albums: readonly Album[],
  artists: readonly Artist[],
  selected: readonly string[] = [],
  reverse = false,
) {
  const keys = composerAlbumNames(albums, artists, selected);
  return [...albums].sort(
    (a, b) =>
      ((keys.get(a.reference) ?? "").localeCompare(keys.get(b.reference) ?? "") ||
        compareAlbumTitles(a.title, b.title) ||
        a.reference.localeCompare(b.reference)) * (reverse ? -1 : 1),
  );
}
