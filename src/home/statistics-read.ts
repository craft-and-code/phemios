import { t } from "../i18n";
import { createMemo } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { afterAedeReadContention } from "../library/aede-read-contention";
import { sourceCapabilities } from "../library/album-visibility";
import { requestAede } from "../platform/desktop";
import { parseHomeStatistics } from "./projection";
/** Request all supported visible windows once; choosing a smaller top is a presentation preference. */
export function homeStatisticsQuery(expanded = true): Record<string, string> {
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* The actual civil offset remains available without IANA runtime data. */
  }
  if (timezone && timezone.length <= 128)
    return {
      albums_limit: "100",
      tracks_limit: expanded ? "100" : "10",
      artists_limit: expanded ? "100" : "50",
      genres_limit: "20",
      timezone,
    };
  const offset = -new Date().getTimezoneOffset();
  if (!Number.isInteger(offset) || Math.abs(offset) > 840)
    throw new Error(t("Fuseau horaire local indisponible."));
  return {
    albums_limit: "100",
    tracks_limit: expanded ? "100" : "10",
    artists_limit: expanded ? "100" : "50",
    genres_limit: "20",
    timezone_offset_minutes: String(offset),
  };
}
/** Capability and response admission use the same captured login; no resident catalogue is turned into fake statistics. */
export async function readHomeStatistics(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
) {
  if (!current()) return;
  const features = await afterAedeReadContention(() => sourceCapabilities(source, owner), current);
  if (!current() || !features) return;
  if (!features.includes("home_statistics_v1"))
    throw new Error(
      t("Mettez à jour Aède puis reconnectez-vous pour afficher vos statistiques personnelles."),
    );
  const raw = await afterAedeReadContention(
    () =>
      requestAede(
        "/api/me/v1/home-statistics",
        homeStatisticsQuery(features.includes("home_statistics_v2")),
        "GET",
        null,
        source,
        owner,
      ),
    current,
  );
  if (!current()) return;
  return {
    ...parseHomeStatistics(raw, source),
    top_limits: features.includes("home_statistics_v2")
      ? { albums: 100, tracks: 100, artists: 100 }
      : { albums: 100, tracks: 10, artists: 50 },
  };
}

/** Retain displayed facts while the same account's acknowledged listening refreshes its totals. */
export function createHomeStatisticsRead<Scope extends { owner: AccountSession; source: SourceId }>(
  scope: () => Scope | false,
  checkpoint: (source: SourceId) => string | undefined,
) {
  const input = createMemo<{ scope: Scope; checkpoint: string | undefined } | false>((previous) => {
    const held = scope();
    if (!held) return false;
    const revision = checkpoint(held.source);
    if (previous && previous.scope === held && (!revision || revision === previous.checkpoint))
      return previous;
    return { scope: held, checkpoint: revision };
  }, false);
  const read = createDiagnosticRead(
    input,
    ({ scope: held }, admission) => readHomeStatistics(held.owner, held.source, admission.current),
    { retainWithin: ({ scope: held }) => held, retainOnError: true },
  );
  return {
    ...read,
    retainedError() {
      const failure = read.error();
      return failure && read.current()
        ? t(
            "Actualisation des statistiques impossible. Dernières données disponibles affichées. {0}",
            failure,
          )
        : "";
    },
  };
}

/** Explicit refresh reads Aède totals after client declarations have been acknowledged, without crossing owners. */
export async function refreshHomeStatistics(
  current: () => boolean,
  flush: () => Promise<void>,
  read: () => unknown,
  widgets: readonly (() => unknown)[] = [],
) {
  try {
    await flush();
  } finally {
    if (current())
      await Promise.allSettled(
        [read, ...widgets].map((load) =>
          Promise.resolve().then(() => (current() ? load() : undefined)),
        ),
      );
  }
}
