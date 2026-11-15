/** Parsed version-one engine facts; presentation never creates new statistical evidence. */
export type Rank = {
  reference: string;
  release?: string;
  title: string;
  play_count: number;
  completed_track_visits: number;
  known_native_ms: number;
  last_played_at: number;
};
export type Completed = {
  reference: string;
  title: string;
  completed: true;
  last_completed_track_at: number | null;
};
export type External = {
  key: string;
  title: string;
  duration_ms: number;
  listens: number;
  last_at: number;
};
export type Day = {
  date: string;
  start_at: number;
  end_at: number;
  native_ms: number;
  native_visits: number;
  coverage: "complete" | "partial" | "unknown" | "not_started";
};
export const summaryKeys = [
  "favourite_artists",
  "favourite_albums",
  "favourite_tracks",
  "rated_items",
  "noted_items",
  "tags",
  "playlists",
  "collections",
  "unique_played_tracks",
  "unique_played_albums",
  "unique_played_artists",
  "completed_albums",
] as const;
/** Validated engine facts retain their original scopes; the mapper never recomputes listening evidence. */
export interface HomeStatistics {
  version: 1;
  account_created_at: number | null;
  generated_at: number;
  scanned_at: number;
  timezone: string | null;
  timezone_offset_minutes: number;
  coverage: {
    completed_album_count: number;
    retained_native_events: number;
    retained_scrobbles: number;
    native_duration_complete: boolean;
    unresolved_track_visits: number;
  };
  duration: {
    recorded_native_ms: number | null;
    known_native_ms: number;
    retained_native_ms: number;
    since_account_creation_ms: number | null;
    coverage: "complete_recorded_history" | "partial";
  };
  top_albums: Rank[];
  top_tracks: Rank[];
  top_artists: Rank[];
  top_genres: Rank[];
  last_album: { reference: string; title: string; last_played_at: number } | null;
  last_compilation?: { reference: string; title: string; last_played_at: number } | null;
  top_limits?: { albums: number; tracks: number; artists: number };
  completed_albums: Completed[];
  daily: Day[];
  personal_summary: Record<(typeof summaryKeys)[number], number> & {
    favourites?: number;
    average_rating?: number | null;
  };
  external: { radios: External[]; podcasts: External[]; client_declared: true };
}
