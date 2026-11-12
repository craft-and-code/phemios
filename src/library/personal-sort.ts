import { locale } from "../i18n";
import { normalizeName } from "./filtering";

export type PersonalSortMode = "added" | "alphabetical";
export type PersonalTrackOrder = "annotation_created" | "annotation_created-" | "title" | "title-";

/** Tracks use the same requested direction on the complete Aède result, before slicing. */
export function personalTrackOrder(mode: PersonalSortMode, reverse: boolean): PersonalTrackOrder {
  return mode === "alphabetical"
    ? reverse
      ? "title-"
      : "title"
    : reverse
      ? "annotation_created-"
      : "annotation_created";
}

/** Unknown dates or names stay last in either direction; existing rows retain their identity. */
export function sortedPersonalRows<T extends { reference: string }>(
  rows: readonly T[],
  mode: PersonalSortMode,
  reverse: boolean,
  title: (row: T) => string | undefined,
  created: (row: T) => number | undefined,
): T[] {
  const collator = new Intl.Collator(locale());
  const direction = reverse ? -1 : 1;
  return rows
    .map((row) => ({
      row,
      key:
        mode === "alphabetical"
          ? normalizeName(title(row) ?? "") || undefined
          : created(row) || undefined,
    }))
    .sort((a, b) => {
      const order =
        a.key === undefined
          ? Number(b.key !== undefined)
          : b.key === undefined
            ? -1
            : direction *
              (typeof a.key === "number" && typeof b.key === "number"
                ? a.key - b.key
                : collator.compare(String(a.key), String(b.key)));
      return (
        order ||
        (a.row.reference < b.row.reference ? -1 : a.row.reference > b.row.reference ? 1 : 0)
      );
    })
    .map(({ row }) => row);
}
