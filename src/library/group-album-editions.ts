import type { Album } from "./types";
import type { Annotation } from "./server";
import { referenceSource } from "./sources";
/** Complete local lists only: paged catalogues are grouped in Aède before pagination. */
export function groupAlbumEditions(
  rows: readonly Album[],
  annotations: Readonly<Record<string, Annotation | undefined>>,
) {
  const groups = new Map<string, Album[]>();
  for (const row of rows) {
    const key = row.editionGroup
      ? `${referenceSource(row.reference)}:${row.editionGroup}`
      : row.reference;
    const held = groups.get(key);
    if (held) held.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((rows) => {
    const preferred = rows.filter((row) => annotations[row.reference]?.preferred_edition);
    return preferred.length === 1 ? preferred[0]! : rows[0]!;
  });
}
