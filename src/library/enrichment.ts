import { locale } from "../i18n";
import type { ToolPreferences } from "./tool-preferences";
import type { Job } from "./jobs";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import type { SourceId } from "./sources";
/** Explicit operations share one configuration but report every source's independent outcome. */
export async function startEnrichment(
  sources: readonly SourceId[],
  start: (source: SourceId) => Promise<{ task_id: number }>,
) {
  const results = await Promise.allSettled(sources.map((source) => start(source)));
  return results.map((result, i) => ({
    source: sources[i]!,
    ...(result.status === "fulfilled"
      ? { task: result.value.task_id }
      : { error: String(result.reason) }),
  }));
}

/** Explicit job flags plus bounded engine-owned selectors; the server validates supported combinations. */
export type EnrichmentOptions = Record<string, boolean | string | string[]>;
/** Label marks need identified label IDs before the explicitly requested Fanart pass. */
export function enrichmentOptions(
  value: Pick<
    ToolPreferences,
    "summaries" | "discography" | "covers" | "fanart" | "lyrics" | "discogs"
  > &
    Partial<Pick<ToolPreferences, "credits" | "portraits" | "identify">>,
): EnrichmentOptions {
  return {
    musicbrainz: true,
    summaries: value.summaries,
    discography: value.discography,
    ...(value.credits ? { credits: true } : {}),
    ...(value.portraits ? { portraits: true } : {}),
    ...(value.identify ? { identify: true } : {}),
    ...(value.summaries ? { lang: locale() } : {}),
    covers: value.covers,
    images: value.covers,
    fanart: value.fanart,
    lyrics: value.lyrics,
    labels: value.fanart || value.discogs,
    discogs: value.discogs,
    yes: true,
  };
}

/** Confirm additive enrichment capabilities before submitting a non-replayed job on the captured login. */
export async function startSourceEnrichment(
  source: SourceId,
  options: EnrichmentOptions,
  isCurrent: () => boolean,
): Promise<{ task_id: number }> {
  const fingerprint = options.fingerprint === true;
  if (fingerprint || options.discogs || options.musicbrainz || options.artist) {
    const status = await requestAede<{ capabilities?: unknown }>(
      "/api/v1/status",
      {},
      "GET",
      undefined,
      source,
    );
    if (
      fingerprint &&
      (!Array.isArray(status?.capabilities) || !status.capabilities.includes("fingerprint_job"))
    )
      throw new Error(
        t("Mettez à jour puis redémarrez Aède pour calculer les empreintes Chromaprint."),
      );
    if (
      !status ||
      !Array.isArray(status.capabilities) ||
      (options.discogs && !status.capabilities.includes("fetch_discogs"))
    )
      throw new Error(
        t("Mettez à jour puis redémarrez Aède pour récupérer les biographies Discogs des labels."),
      );
    if (options.artist && !status.capabilities.includes("fetch_artist_summary_links"))
      throw new Error(
        t("Mettez à jour puis redémarrez Aède pour récupérer la biographie de cet artiste."),
      );
    if (
      options.musicbrainz &&
      (!Array.isArray(status?.capabilities) ||
        !status.capabilities.includes("fetch_musicbrainz_first"))
    )
      throw new Error(
        t(
          "Mettez à jour puis redémarrez Aède pour identifier les nouveaux artistes avec MusicBrainz avant l’enrichissement.",
        ),
      );
  }
  if (!isCurrent()) throw new Error(t("Session invalide."));
  const result = await requestAede<{ task_id: number }>(
    fingerprint ? "/api/admin/v1/fingerprint" : "/api/admin/v1/fetch",
    {},
    "POST",
    fingerprint ? {} : options,
    source,
  );
  if (!isCurrent()) throw new Error(t("Session invalide."));
  return result;
}

export function isEnrichmentJob(job: Job | undefined): boolean {
  return job?.kind === "fetch" || job?.kind === "fingerprint";
}

/** Unknown tracking outcomes remain active until Aède confirms completion or the session changes. */
export function hasActiveEnrichment(jobs: readonly Job[]): boolean {
  return jobs.some((job) => isEnrichmentJob(job) && ["queued", "running"].includes(job.status));
}
/** Keep active work visible and limit completed diagnostics without deleting Aède task records. */
export function visibleEnrichmentJobs(jobs: readonly Job[]): Job[] {
  const rows = jobs.filter(isEnrichmentJob).reverse();
  return [
    ...rows.filter((job) => ["queued", "running"].includes(job.status)),
    ...rows.filter((job) => !["queued", "running"].includes(job.status)).slice(0, 3),
  ];
}

/** Settings display the initiating profile's launch result; accepted jobs retain their own lifetime. */
export async function completeEnrichmentLaunch(options: {
  current: () => boolean;
  launch: () => Promise<Awaited<ReturnType<typeof startEnrichment>> | undefined>;
  confirm: (results: Awaited<ReturnType<typeof startEnrichment>>) => void;
  failure: (failure: unknown) => void;
}): Promise<void> {
  if (!options.current()) return;
  try {
    const results = await options.launch();
    if (results && options.current()) options.confirm(results);
  } catch (failure) {
    if (options.current()) options.failure(failure);
  }
}
