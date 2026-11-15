import type { SourceId } from "../library/sources";
/** Fictional engine projection; no private account, network or filesystem activity. */
export function homeStatisticsFixture(source: SourceId = "server") {
  const first = Date.UTC(2026, 0, 1) / 1000,
    generated = first + 6 * 86400 + 43200;
  const ref = (kind: string, id: string) =>
    `${kind}:${source === "local" ? "@phemios/local/" : ""}${id}`;
  const rank = (kind: string, id: string, title: string) => ({
    reference: ref(kind, id),
    title,
    play_count: 12,
    completed_track_visits: 2,
    known_native_ms: 60000,
    last_played_at: generated - 60,
  });
  return {
    version: 1,
    account_created_at: first - 86400,
    generated_at: generated,
    scanned_at: 42,
    timezone: "UTC",
    timezone_offset_minutes: 0,
    semantics: {
      ranking_metric: "track_visits_including_client_scrobbles",
      duration_metric: "recorded_native_history",
      daily_attribution: "native_visit_start_day",
      completed_albums: "all_track_placements_completed_across_sessions",
    },
    coverage: {
      completed_album_count: 1,
      retained_native_events: 2,
      retained_scrobbles: 1,
      native_duration_complete: true,
      unresolved_track_visits: 0,
    },
    duration: {
      recorded_native_ms: 60000 as number | null,
      known_native_ms: 60000,
      retained_native_ms: 60000,
      since_account_creation_ms: null as number | null,
      coverage: "complete_recorded_history",
    },
    top_albums: [rank("release", "one", "Example album")],
    top_tracks: [{ ...rank("track", "one", "Example track"), release: ref("release", "one") }],
    top_artists: [rank("artist", "one", "Example artist")],
    top_genres: [rank("genre", "jazz", "Jazz")],
    last_album: {
      reference: ref("release", "one"),
      title: "Example album",
      last_played_at: generated - 60,
    },
    completed_albums: [
      {
        reference: ref("release", "one"),
        title: "Example album",
        completed: true,
        last_completed_track_at: null as number | null,
      },
    ],
    daily: Array.from({ length: 7 }, (_, i) => ({
      date: new Date((first + i * 86400) * 1000).toISOString().slice(0, 10),
      start_at: first + i * 86400,
      end_at: first + (i + 1) * 86400,
      native_ms: i === 6 ? 60000 : 0,
      native_visits: i === 6 ? 2 : 0,
      coverage: "complete",
    })),
    personal_summary: {
      favourite_albums: 1,
      favourite_artists: 1,
      favourite_tracks: 1,
      rated_items: 3,
      noted_items: 1,
      tags: 2,
      playlists: 1,
      collections: 2,
      unique_played_tracks: 1,
      unique_played_albums: 1,
      unique_played_artists: 1,
      completed_albums: 1,
    },
    external: {
      radios: [
        {
          key: "station-one",
          title: "Example radio",
          duration_ms: 90000,
          listens: 8,
          last_at: generated - 10,
        },
      ],
      podcasts: [
        {
          key: "opaque-feed-hash",
          title: "Example podcast",
          duration_ms: 120000,
          listens: 9,
          last_at: generated - 5,
        },
      ],
      client_declared: true,
    },
  };
}
