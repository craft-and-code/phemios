import type { Station } from "./directory";
/** Count each station once per declared style; empty and case-only duplicate tags are ignored. */
export function radioGenres(stations: readonly Station[]) {
  const genres = new Map<string, { id: string; label: string; count: number }>();
  for (const station of stations) {
    const seen = new Set<string>();
    for (const raw of station.tags.split(",")) {
      const label = raw.trim(),
        id = label.toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const existing = genres.get(id);
      if (existing) existing.count++;
      else genres.set(id, { id, label: label.charAt(0).toUpperCase() + label.slice(1), count: 1 });
    }
  }
  return [...genres.values()].sort((a, b) => a.id.localeCompare(b.id));
}
/** Filter only the retained directory page, without resolving or restarting any stream. */
export function radiosInGenre(stations: readonly Station[], genre: string | undefined) {
  return genre
    ? stations.filter((station) =>
        station.tags.split(",").some((tag) => tag.trim().toLowerCase() === genre),
      )
    : stations;
}
