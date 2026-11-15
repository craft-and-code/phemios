import { t } from "../i18n";
import { referenceSource, type SourceId } from "../library/sources";
import { summaryKeys, type Rank, type Day, type HomeStatistics } from "./projection-types";
function invalid(): never {
  throw new Error(t("Statistiques personnelles Aède invalides."));
}
function object(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid();
  return raw as Record<string, unknown>;
}
function integer(raw: unknown, signed = false): number {
  if (!Number.isSafeInteger(raw) || (!signed && Number(raw) < 0)) return invalid();
  return Number(raw);
}
function nullable(raw: unknown): number | null {
  return raw === null ? null : integer(raw);
}
function text(raw: unknown, maximum = 65536): string {
  if (typeof raw !== "string" || raw.length > maximum) return invalid();
  return raw;
}
function bool(raw: unknown): boolean {
  if (typeof raw !== "boolean") return invalid();
  return raw;
}
function list<T>(raw: unknown, maximum: number, parse: (raw: unknown) => T): T[] {
  if (!Array.isArray(raw) || raw.length > maximum) return invalid();
  return raw.map(parse);
}
function unique<T>(rows: T[], key: (row: T) => string): T[] {
  if (new Set(rows.map(key)).size !== rows.length) return invalid();
  return rows;
}
function reference(raw: unknown, kind: string, source: SourceId): string {
  const value = text(raw, 16384);
  if (
    !value.startsWith(`${kind}:`) ||
    value.length <= kind.length + 1 ||
    referenceSource(value) !== source
  )
    return invalid();
  return value;
}
function calendar(raw: unknown): string {
  const value = text(raw, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    return invalid();
  return value;
}
/** Nested references must already belong to the selected source after shared native/Web federation. */
export function parseHomeStatistics(raw: unknown, source: SourceId): HomeStatistics {
  const row = object(raw),
    coverage = object(row.coverage),
    duration = object(row.duration),
    semantics = object(row.semantics),
    external = object(row.external),
    summary = object(row.personal_summary);
  if (
    row.version !== 1 ||
    semantics.ranking_metric !== "track_visits_including_client_scrobbles" ||
    semantics.duration_metric !== "recorded_native_history" ||
    semantics.daily_attribution !== "native_visit_start_day" ||
    semantics.completed_albums !== "all_track_placements_completed_across_sessions" ||
    external.client_declared !== true
  )
    return invalid();
  const rank =
    (kind: string) =>
    (raw: unknown): Rank => {
      const value = object(raw);
      if (kind !== "track" && value.release !== undefined) return invalid();
      const parsed = {
        reference: reference(value.reference, kind, source),
        ...(value.release !== undefined
          ? { release: reference(value.release, "release", source) }
          : {}),
        title: text(value.title),
        play_count: integer(value.play_count),
        completed_track_visits: integer(value.completed_track_visits),
        known_native_ms: integer(value.known_native_ms),
        last_played_at: integer(value.last_played_at),
      };
      if (parsed.completed_track_visits > parsed.play_count) return invalid();
      return parsed;
    };
  const ranks = (value: unknown, kind: string, maximum: number) =>
    unique(list(value, maximum, rank(kind)), (row) => row.reference);
  const completed = unique(
    list(row.completed_albums, 100, (raw) => {
      const value = object(raw);
      if (value.completed !== true) return invalid();
      return {
        reference: reference(value.reference, "release", source),
        title: text(value.title),
        completed: true as const,
        last_completed_track_at: nullable(value.last_completed_track_at),
      };
    }),
    (value) => value.reference,
  );
  const daily = list(row.daily, 7, (raw) => {
    const value = object(raw),
      kind = value.coverage;
    if (kind !== "complete" && kind !== "partial" && kind !== "unknown" && kind !== "not_started")
      return invalid();
    const day: Day = {
      date: calendar(value.date),
      start_at: integer(value.start_at, true),
      end_at: integer(value.end_at, true),
      native_ms: integer(value.native_ms),
      native_visits: integer(value.native_visits),
      coverage: kind,
    };
    if (
      day.end_at < day.start_at ||
      (day.coverage === "not_started" && (day.native_ms !== 0 || day.native_visits !== 0))
    )
      return invalid();
    return day;
  });
  if (
    daily.length !== 7 ||
    daily.some(
      (day, i) =>
        i > 0 &&
        (Date.parse(day.date) - Date.parse(daily[i - 1]!.date) !== 86400000 ||
          day.start_at !== daily[i - 1]!.end_at),
    )
  )
    return invalid();
  const externalRows = (raw: unknown) =>
    unique(
      list(raw, 5, (raw) => {
        const value = object(raw),
          key = text(value.key, 256),
          title = text(value.title, 512);
        if (!key.trim() || !title.trim()) return invalid();
        return {
          key,
          title,
          duration_ms: integer(value.duration_ms),
          listens: integer(value.listens),
          last_at: integer(value.last_at),
        };
      }),
      (value) => value.key,
    );
  let last: HomeStatistics["last_album"] = null;
  if (row.last_album !== null) {
    const value = object(row.last_album);
    last = {
      reference: reference(value.reference, "release", source),
      title: text(value.title),
      last_played_at: integer(value.last_played_at),
    };
  }
  if (duration.coverage !== "complete_recorded_history" && duration.coverage !== "partial")
    return invalid();
  const parsed: HomeStatistics = {
    version: 1,
    account_created_at: nullable(row.account_created_at),
    generated_at: integer(row.generated_at),
    scanned_at: integer(row.scanned_at),
    timezone: row.timezone === null ? null : text(row.timezone, 128),
    timezone_offset_minutes: integer(row.timezone_offset_minutes, true),
    coverage: {
      completed_album_count: integer(coverage.completed_album_count),
      retained_native_events: integer(coverage.retained_native_events),
      retained_scrobbles: integer(coverage.retained_scrobbles),
      native_duration_complete: bool(coverage.native_duration_complete),
      unresolved_track_visits: integer(coverage.unresolved_track_visits),
    },
    duration: {
      recorded_native_ms: nullable(duration.recorded_native_ms),
      known_native_ms: integer(duration.known_native_ms),
      retained_native_ms: integer(duration.retained_native_ms),
      since_account_creation_ms: nullable(duration.since_account_creation_ms),
      coverage: duration.coverage,
    },
    top_albums: ranks(row.top_albums, "release", 100),
    top_tracks: ranks(row.top_tracks, "track", 100),
    top_artists: ranks(row.top_artists, "artist", 100),
    top_genres: ranks(row.top_genres, "genre", 20),
    last_album: last,
    ...(Object.hasOwn(row, "last_compilation")
      ? {
          last_compilation:
            row.last_compilation === null
              ? null
              : (() => {
                  const compilation = object(row.last_compilation);
                  return {
                    reference: reference(compilation.reference, "release", source),
                    title: text(compilation.title),
                    last_played_at: integer(compilation.last_played_at),
                  };
                })(),
        }
      : {}),
    completed_albums: completed,
    daily,
    personal_summary: {
      ...(Object.fromEntries(summaryKeys.map((key) => [key, integer(summary[key])])) as Record<
        (typeof summaryKeys)[number],
        number
      >),
      ...(summary.favourites === undefined ? {} : { favourites: integer(summary.favourites) }),
      ...(summary.average_rating === undefined
        ? {}
        : {
            average_rating:
              summary.average_rating === null
                ? null
                : typeof summary.average_rating === "number" &&
                    Number.isFinite(summary.average_rating)
                  ? summary.average_rating
                  : invalid(),
          }),
    },
    external: {
      radios: externalRows(external.radios),
      podcasts: externalRows(external.podcasts),
      client_declared: true,
    },
  };
  if (
    (parsed.personal_summary.average_rating != null &&
      (parsed.personal_summary.average_rating < 1 || parsed.personal_summary.average_rating > 5)) ||
    Math.abs(parsed.timezone_offset_minutes) > 840 ||
    parsed.coverage.completed_album_count < completed.length ||
    parsed.personal_summary.completed_albums !== parsed.coverage.completed_album_count ||
    parsed.coverage.retained_native_events > 500 ||
    parsed.coverage.retained_scrobbles > 500 ||
    parsed.duration.known_native_ms < parsed.duration.retained_native_ms ||
    (parsed.duration.recorded_native_ms !== null &&
      parsed.duration.recorded_native_ms !== parsed.duration.known_native_ms) ||
    parsed.coverage.native_duration_complete !== (parsed.duration.recorded_native_ms !== null) ||
    (parsed.duration.coverage === "complete_recorded_history") !==
      parsed.coverage.native_duration_complete
  )
    return invalid();
  return parsed;
}
