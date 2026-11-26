export type CoverageColumn =
  "title" | "current" | "missing" | "stale" | "failed" | "spectra" | "integrity";
export interface CoverageSort {
  column: CoverageColumn;
  direction: "asc" | "desc";
}
/** The analysis table opens in the album picker's title order. */
export const initialCoverageSort: CoverageSort = { column: "title", direction: "asc" };
export function nextCoverageSort(current: CoverageSort, column: CoverageColumn): CoverageSort {
  return {
    column,
    direction:
      current.column === column
        ? current.direction === "asc"
          ? "desc"
          : "asc"
        : column === "title"
          ? "asc"
          : "desc",
  };
}
