import type { Album } from "./types";
import type { Annotation } from "./server";
import { referenceSource } from "./sources";
import { catalogAlbumsForView } from "./filtering";
import { albumListeningCatalog, type Section } from "../navigation/routes";
/** Edition groups are source-local; retain exact identities for ungrouped releases. */
export function albumEditionKey(row: Album) {
  return row.editionGroup ? `${referenceSource(row.reference)}:${row.editionGroup}` : row.reference;
}
/** Complete local lists only: paged catalogues are grouped in Aède before pagination. */
export function groupAlbumEditions(
  rows: readonly Album[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
) {
  const groups = new Map<string, Album[]>();
  for (const row of rows) {
    const key = albumEditionKey(row);
    const held = groups.get(key);
    if (held) held.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((rows) => {
    const preferred = rows.filter((row) => annotations[row.reference]?.preferred_edition);
    return preferred.length === 1 ? preferred[0]! : rows[0]!;
  });
}

/** The shell's counts and histograms use the same edition projection as its cards. */
export function catalogAlbumEditions(
  rows: readonly Album[],
  view: Section,
  annotations: Readonly<Record<string, Annotation | undefined>>,
  separate = false,
) {
  return catalogAlbumsForView(
    separate || !albumListeningCatalog(view) ? rows : groupAlbumEditions(rows, annotations),
    view,
  );
}
