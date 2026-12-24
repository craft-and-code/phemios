import { createMemo } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { createDiagnosticRead } from "./diagnostic-read";
import type { AccountSession } from "./server";
import { referenceSource, sourceLabel, type SourceId } from "./sources";

const recentListeningLimit = 200;

/** Count recent visits by exact edition using the history page's track projection. */
export function recentAlbumVisits(raw: unknown, source: SourceId): ReadonlyMap<string, number> {
  const invalid = () => new Error(t("Historique Aède invalide."));
  const page = raw as {
    total: number;
    offset?: number;
    limit?: number;
    items: { track: string }[];
    tracks?: { track: string; release: string | null }[];
  };
  const valid = (value: unknown, kind: string): value is string =>
    typeof value === "string" &&
    value.startsWith(`${kind}:`) &&
    value.length > kind.length + 1 &&
    value.length <= 16420 &&
    referenceSource(value) === source;
  if (
    !page ||
    !Number.isSafeInteger(page.total) ||
    page.total < 0 ||
    (page.offset !== undefined && page.offset !== 0) ||
    (page.limit !== undefined && page.limit !== recentListeningLimit) ||
    !Array.isArray(page.items) ||
    page.items.length !== Math.min(page.total, recentListeningLimit) ||
    page.items.some((row) => !row || !valid(row.track, "track"))
  )
    throw invalid();
  if (page.tracks === undefined && page.items.length)
    throw new Error(t("Historique d’écoute indisponible."));
  const tracks = page.tracks === undefined ? [] : page.tracks;
  if (!Array.isArray(tracks) || tracks.length > page.items.length) throw invalid();
  const expectedTracks = new Set(page.items.map(({ track }) => track));
  const releases = new Map<string, string>();
  for (const row of tracks) {
    if (
      !row ||
      !expectedTracks.delete(row.track) ||
      !(row.release === null || valid(row.release, "release"))
    )
      throw invalid();
    if (row.release !== null) releases.set(row.track, row.release);
  }
  const counts = new Map<string, number>();
  for (const { track } of page.items) {
    const release = releases.get(track);
    if (release) counts.set(release, (counts.get(release) ?? 0) + 1);
  }
  return counts;
}

/** Read one bounded, private history page per connected source only for the listening order. */
export function createArtistAlbumListening(options: {
  enabled: () => boolean;
  session: (source: SourceId) => AccountSession | undefined;
  policy: () => string;
  checkpoint: (source: SourceId) => string | undefined;
}) {
  function read(source: SourceId) {
    const ownerScope = createMemo(() => {
      const owner = options.enabled() ? options.session(source) : undefined;
      return owner ? { owner, policy: options.policy() } : undefined;
    });
    const checkpoint = createMemo<string | undefined>((previous) =>
      ownerScope() ? (options.checkpoint(source) ?? previous) : undefined,
    );
    return createDiagnosticRead(
      () => {
        const scope = ownerScope();
        return scope ? { scope, checkpoint: checkpoint() } : false;
      },
      async ({ scope }) =>
        recentAlbumVisits(
          await requestAede(
            "/api/me/v1/history",
            { offset: "0", limit: String(recentListeningLimit) },
            "GET",
            null,
            source,
            scope.owner,
          ),
          source,
        ),
      { retainOnError: true, retainWithin: ({ scope }) => scope },
    );
  }
  const reads = { local: read("local"), server: read("server") };
  return {
    visits(reference: string) {
      const counts = reads[referenceSource(reference)].current();
      return counts ? (counts.get(reference) ?? 0) : undefined;
    },
    error: () =>
      (["local", "server"] as const)
        .flatMap((source) => {
          const error = reads[source].error();
          return error ? [`${sourceLabel(source)} · ${error}`] : [];
        })
        .join(" · "),
  };
}
