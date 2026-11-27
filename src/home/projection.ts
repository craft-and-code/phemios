import { locale, t } from "../i18n";
import { durationLabel, numberLabel } from "../library/statistics";
import type {
  HomeDashboardData,
  HomeMediaItem,
  HomeResource,
} from "../components/home-dashboard/types";
import { summaryKeys, type Rank, type External, type HomeStatistics } from "./projection-types";
export { parseHomeStatistics } from "./projection-schema";
export type { HomeStatistics } from "./projection-types";
function dateLabel(value: number | null): string | undefined {
  if (value === null || value === 0 || !Number.isFinite(new Date(value * 1000).getTime()))
    return undefined;
  return new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(new Date(value * 1000));
}
/** Loading/errors do not retain facts from another owner or convert missing data into empty measurements. */
export function emptyHomeData(
  status: "loading" | "unavailable" | "error" = "loading",
  message?: string,
): HomeDashboardData {
  const resource = (): HomeResource<never> => ({ status, ...(message ? { message } : {}) });
  return {
    personalSummary: resource(),
    topAlbums: resource(),
    topTracks: resource(),
    topArtists: resource(),
    lastAlbum: resource(),
    lastCompilation: resource(),
    completedAlbums: resource(),
    listeningTime: resource(),
    weeklyListening: resource(),
    radios: resource(),
    podcasts: resource(),
    genres: resource(),
    weather: resource(),
  };
}
/** Format shared measured facts only; no duration multiplication, inferred completion or percentage denominator. */
export function homeDataFromStatistics(stats: HomeStatistics): HomeDashboardData {
  const ranks = (rows: Rank[], kind: HomeMediaItem["kind"]): HomeMediaItem[] =>
    rows.map((row) => ({
      id: row.reference,
      title: row.title,
      kind,
      releaseReference: row.release,
      value: t("{0} visite(s) de piste", numberLabel(row.play_count)),
    }));
  const rankNote = t(
    "Les classements comptent les visites de pistes, y compris les déclarations des clients.",
  );
  const completed: HomeMediaItem[] = stats.completed_albums.map((row) => {
    const date = dateLabel(row.last_completed_track_at);
    return {
      id: row.reference,
      kind: "album",
      title: row.title,
      subtitle: date
        ? t("Dernière piste terminée : {0}", date)
        : t("Date de dernière complétion inconnue."),
    };
  });
  const summaryLabels = [
    "Artistes favoris",
    "Albums favoris",
    "Pistes favorites",
    "Évaluations directes",
    "Notes personnelles",
    "Étiquettes personnelles distinctes",
    "Listes de lecture M3U",
    "Collections",
    "Pistes écoutées",
    "Albums écoutés",
    "Artistes écoutés",
    "Albums écoutés en entier",
  ];
  const summary = summaryKeys.map((key, i) => ({
    label: t(summaryLabels[i]!),
    value: numberLabel(stats.personal_summary[key]),
  }));
  if (stats.personal_summary.favourites !== undefined)
    summary.unshift({ label: t("Favoris"), value: numberLabel(stats.personal_summary.favourites) });
  if (stats.personal_summary.average_rating != null) {
    const ratedAt = summary.findIndex((row) => row.label === t("Évaluations directes"));
    summary.splice(ratedAt + 1, 0, {
      label: t("Note moyenne :"),
      value: `${stats.personal_summary.average_rating.toLocaleString(locale(), { maximumFractionDigits: 2 })} / 5`,
    });
  }
  const lastDate = dateLabel(stats.last_album?.last_played_at ?? null);
  const missingLifetime = t("La durée complète depuis la création du compte est inconnue.");
  const incompleteWeek = stats.daily.some(
    (day) => day.coverage === "partial" || day.coverage === "unknown",
  );
  const externalRows = (rows: External[], kind: "radio" | "podcast"): HomeMediaItem[] =>
    rows.map((row) => ({
      id: row.key,
      kind,
      title: row.title,
      playable: false,
      value: durationLabel(row.duration_ms),
    }));
  const ready = <T>(value: T, incomplete?: string): HomeResource<T> => ({
    status: "ready",
    value,
    ...(incomplete ? { incomplete } : {}),
  });
  const yesterday = stats.daily.at(-2)!;
  const yesterdayKnown =
    yesterday.coverage === "complete" ||
    yesterday.coverage === "not_started" ||
    yesterday.native_ms > 0;
  const yesterdayMetric = {
    label: t("Écoute de la veille"),
    value: yesterdayKnown ? durationLabel(yesterday.native_ms) : t("Durée inconnue"),
    ...(yesterday.coverage === "partial" || yesterday.coverage === "unknown"
      ? { detail: t("Minimum connu dans l’historique enregistré.") }
      : {}),
  };
  const noDuration =
    stats.duration.recorded_native_ms === null && stats.duration.known_native_ms === 0;
  return {
    personalSummary: ready(summary),
    topAlbums: ready(ranks(stats.top_albums, "album"), rankNote),
    topTracks: ready(ranks(stats.top_tracks, "track"), rankNote),
    topArtists: ready(ranks(stats.top_artists, "artist"), rankNote),
    lastAlbum: ready(
      stats.last_album
        ? {
            id: stats.last_album.reference,
            kind: "album",
            title: stats.last_album.title,
            ...(lastDate ? { subtitle: lastDate } : {}),
          }
        : null,
    ),
    lastCompilation:
      stats.last_compilation === undefined
        ? {
            status: "unavailable",
            message: t("Mettez à jour Aède pour distinguer la dernière compilation."),
          }
        : ready(
            stats.last_compilation
              ? {
                  id: stats.last_compilation.reference,
                  kind: "album",
                  title: stats.last_compilation.title,
                  subtitle: dateLabel(stats.last_compilation.last_played_at),
                }
              : null,
          ),
    completedAlbums: ready({
      value: numberLabel(stats.coverage.completed_album_count),
      detail: t("Complétion cumulée entre plusieurs sessions."),
      items: completed,
    }),
    listeningTime: noDuration
      ? {
          status: "unavailable",
          message: t("Durée d’écoute inconnue."),
          incomplete: missingLifetime,
        }
      : ready(
          {
            secondary: yesterdayMetric,
            value: durationLabel(
              stats.duration.recorded_native_ms ?? stats.duration.known_native_ms,
            ),
            detail:
              stats.duration.recorded_native_ms === null
                ? t("Minimum connu dans l’historique enregistré.")
                : t("Durée de l’historique enregistré."),
          },
          missingLifetime,
        ),
    weeklyListening: ready(
      stats.daily.map((day) => {
        const label = new Intl.DateTimeFormat(locale(), {
          weekday: "short",
          timeZone: "UTC",
        }).format(new Date(`${day.date}T12:00:00Z`));
        const known =
          day.coverage === "complete" || day.coverage === "not_started" || day.native_ms > 0;
        const duration =
          day.native_ms > 0 && day.native_ms < 60_000 ? t("< 1 min") : durationLabel(day.native_ms);
        const valueLabel =
          day.coverage === "complete" || day.coverage === "not_started"
            ? duration
            : t("{0} · minimum", duration);
        return {
          label,
          ...(known ? { amount: day.native_ms, valueLabel } : { valueLabel: t("Durée inconnue") }),
        };
      }),
      incompleteWeek
        ? t("Certaines journées ne couvrent que la durée connue ; les autres restent inconnues.")
        : undefined,
    ),
    radios: ready(
      externalRows(stats.external.radios, "radio"),
      t("Durées déclarées par les lecteurs radio et podcast."),
    ),
    podcasts: ready(
      externalRows(stats.external.podcasts, "podcast"),
      t("Durées déclarées par les lecteurs radio et podcast."),
    ),
    genres: ready(ranks(stats.top_genres, "genre"), rankNote),
    weather: { status: "unavailable", message: t("Choisir une ville") },
  };
}

/** Match the All selection: annotated music/labels plus collections, with radios kept separate. */
export function homeSummaryWithAccountFavourites(
  summary: HomeDashboardData["personalSummary"],
  counts: {
    annotatedCount: number | undefined;
    radioCount?: number | undefined;
    radioPending?: boolean;
    collectionCount?: number | undefined;
    collectionsPending?: boolean;
  },
): HomeDashboardData["personalSummary"] {
  if (summary.status !== "ready" || !summary.value) return summary;
  const { annotatedCount, radioCount, radioPending, collectionCount, collectionsPending } = counts;
  const total =
    annotatedCount !== undefined && collectionCount !== undefined
      ? annotatedCount + collectionCount
      : undefined;
  const rows = summary.value.map((row) =>
    row.label === t("Favoris")
      ? {
          ...row,
          value:
            total !== undefined && Number.isSafeInteger(total)
              ? numberLabel(total)
              : collectionsPending
                ? "—"
                : t("Indisponible"),
        }
      : row,
  );
  const tracks = rows.findIndex((row) => row.label === t("Pistes favorites"));
  rows.splice(
    tracks < 0 ? rows.length : tracks + 1,
    0,
    {
      label: t("Radios favorites"),
      value:
        radioCount !== undefined ? numberLabel(radioCount) : radioPending ? "—" : t("Indisponible"),
    },
    {
      label: t("Collections favorites"),
      value:
        collectionCount !== undefined
          ? numberLabel(collectionCount)
          : collectionsPending
            ? "—"
            : t("Indisponible"),
    },
  );
  return { ...summary, value: rows };
}
