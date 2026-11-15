/** Find the first queued, unresolved artwork in the caller's priority order. */
export function nextArtworkPriority(
  pending: ReadonlyMap<string, unknown>,
  priorities: Iterable<string>,
  eligible: (id: string) => boolean,
): string | undefined {
  for (const id of priorities) if (pending.has(id) && eligible(id)) return id;
}
