/** Promote visible artwork inside the existing single-worker queue, without adding I/O or concurrency. */
export function nextArtworkIndex<T>(
  rows: readonly T[],
  from: number,
  priorities: ReadonlySet<string>,
  key: (row: T) => string,
): number {
  if (priorities.size) {
    const index = rows.findIndex((row, index) => index >= from && priorities.has(key(row)));
    if (index >= 0) return index;
  }
  return from;
}
