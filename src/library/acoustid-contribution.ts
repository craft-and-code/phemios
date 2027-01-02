import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { libraryToolsRoot, requireLibraryTools } from "./library-tools";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

const path = `${libraryToolsRoot}/acoustid`;
const pageSize = 100;
/** Aède sends one request to AcoustID for each batch; stopping takes effect between two. */
export const contributionBatch = 10;

export interface ContributionTrack {
  reference: string;
  title: string;
  artist: string | null;
  album: string | null;
  recording: string;
  /** AcoustID recognised another recording: the file's tag may be wrong. */
  conflict: string | null;
}
export interface ContributionPage {
  offset: number;
  size: number;
  total: number;
  sent: number;
  known: number;
  noFingerprint: number;
  noRecording: number;
  sharedSource: number;
  items: ContributionTrack[];
}
/** AcoustID was never asked about this library, so nothing it already knows could be left out. */
export const mayOfferKnownTracks = (page: ContributionPage): boolean =>
  page.total > 0 && page.known === 0 && page.items.every((track) => !track.conflict);

export const contributionStatuses = [
  "accepted",
  "refused",
  "file_changed",
  "unreadable",
  "unavailable",
] as const;
export type ContributionStatus = (typeof contributionStatuses)[number];

const invalid = () => new Error(t("Réponse d’administration Aède invalide."));
const record = (value: unknown) => (value ?? {}) as Record<string, unknown>;

export function parseContributionPage(raw: unknown, offset: number): ContributionPage {
  const row = record(raw);
  const count = (value: unknown) => {
    if (!Number.isSafeInteger(value) || Number(value) < 0) throw invalid();
    return Number(value);
  };
  const text = (value: unknown) => {
    if (typeof value !== "string") throw invalid();
    return value;
  };
  const optional = (value: unknown) => (value === null ? null : text(value));
  if (row.offset !== offset || row.size !== pageSize || !Array.isArray(row.items)) throw invalid();
  const total = count(row.total);
  if (row.items.length > Math.min(pageSize, Math.max(0, total - offset))) throw invalid();
  return {
    offset,
    size: pageSize,
    total,
    sent: count(row.sent),
    known: count(row.known),
    noFingerprint: count(row.no_fingerprint),
    noRecording: count(row.no_recording),
    sharedSource: count(row.shared_source),
    items: row.items.map((value: unknown) => {
      const item = record(value);
      return {
        reference: text(item.reference),
        title: text(item.title),
        artist: optional(item.artist),
        album: optional(item.album),
        recording: text(item.recording_id),
        conflict: optional(item.acoustid_recording_id),
      };
    }),
  };
}

export async function readContribution(
  source: SourceId,
  owner: AccountSession,
  offset: number,
  current: () => boolean = () => true,
): Promise<ContributionPage> {
  await requireLibraryTools(source, owner, "acoustid_contribution_v1");
  if (!current()) throw invalid();
  return parseContributionPage(
    await requestAede(path, { offset: String(offset) }, "GET", null, source, owner),
    offset,
  );
}

/** One batch, never repeated automatically: an unanswered request may have arrived. */
export async function sendContribution(
  source: SourceId,
  owner: AccountSession,
  references: string[],
): Promise<ContributionStatus[]> {
  const raw = record(await requestAede(path, {}, "POST", { references }, source, owner));
  if (!Array.isArray(raw.items) || raw.items.length !== references.length) throw invalid();
  return raw.items.map((value: unknown, at) => {
    const item = record(value);
    const status = contributionStatuses.find((name) => name === item.status);
    if (item.reference !== references[at] || !status) throw invalid();
    return status;
  });
}

export interface ContributionOutcome {
  results: { reference: string; status: ContributionStatus }[];
  /** Set when a batch failed; the batches before it keep their results. */
  error: string;
  stopped: boolean;
}

/** Send the chosen tracks batch by batch until the end, a failure or a stop. */
export async function contributeTracks(options: {
  references: readonly string[];
  send: (references: string[]) => Promise<ContributionStatus[]>;
  proceed: () => boolean;
  progress: (done: number) => void;
}): Promise<ContributionOutcome> {
  const results: ContributionOutcome["results"] = [];
  for (let at = 0; at < options.references.length; at += contributionBatch) {
    if (!options.proceed()) return { results, error: "", stopped: true };
    const batch = options.references.slice(at, at + contributionBatch);
    try {
      const statuses = await options.send(batch);
      results.push(...batch.map((reference, index) => ({ reference, status: statuses[index]! })));
    } catch (failure) {
      const error = failure instanceof Error ? failure.message : String(failure);
      return { results, error, stopped: false };
    }
    options.progress(results.length);
  }
  return { results, error: "", stopped: false };
}
