import type { StreamFilters } from "./stream-filters";
import type { Station } from "./directory";
import type { DirectorySnapshot } from "./directory-search";
import type { RadioCriteria } from "./search";
interface BrowseSnapshot {
  inspected?: Station;
  draft: RadioCriteria;
  genre?: string;
  stream?: StreamFilters;
  directory: DirectorySnapshot;
}
function copy(value: BrowseSnapshot): BrowseSnapshot {
  return {
    ...(value.inspected ? { inspected: { ...value.inspected } } : {}),
    ...(value.genre ? { genre: value.genre } : {}),
    ...(value.stream ? { stream: { ...value.stream } } : {}),
    draft: { ...value.draft },
    directory: {
      ...value.directory,
      criteria: { ...value.directory.criteria },
      stations: value.directory.stations.map((station) => ({ ...station })),
    },
  };
}
/** Retain one bounded public directory page for this process, never credentials, favourites or media.
 * Submitted criteria remain distinct from unsent fields; view disposal cannot mutate saved rows.
 */
export function createRadioBrowseSession() {
  let snapshot: BrowseSnapshot | undefined, inspected: Station | undefined;
  return {
    inspect: (station: Station) => {
      inspected = { ...station };
    },
    takeInspection: () => {
      const value = inspected;
      inspected = undefined;
      return value;
    },
    read: () => (snapshot ? copy(snapshot) : undefined),
    remember(
      draft: RadioCriteria,
      directory: DirectorySnapshot,
      genre?: string,
      stream?: StreamFilters,
      inspected?: Station,
    ) {
      if (directory.stations.length > 50) throw new Error("Radio browse page exceeds its bound");
      snapshot = copy({
        draft,
        directory,
        ...(inspected ? { inspected } : {}),
        ...(genre ? { genre } : {}),
        ...(stream ? { stream } : {}),
      });
    },
  };
}
/** Account-independent browsing survives ordinary route remounts and resets when the app exits. */
export const radioBrowseSession = createRadioBrowseSession();
