import type { Job } from "./jobs";
import { referenceSource } from "./sources";

/** A recovered task can carry the server reference instead of the local release field. */
export function trackLyricsJob(jobs: readonly Job[], reference: string): Job | undefined {
  const source = referenceSource(reference);
  let latest: Job | undefined;
  for (const job of jobs) {
    if (
      job.kind === "lyrics" &&
      (job.source ?? "server") === source &&
      (job.release === reference || job.reference === reference) &&
      (!latest || job.task_id > latest.task_id)
    )
      latest = job;
  }
  return latest;
}

export interface LyricsVersion {
  id: number;
  album: string;
  duration_secs: number;
  first_cue_ms?: number;
}
type LyricsResult =
  | { status: "choose"; versions: LyricsVersion[] }
  | { status: "written" | "missing" | "instrumental" };

/** Accept only a complete verdict from the exact, completed Aède lyrics job. */
export function lyricsResult(job: Job | undefined): LyricsResult | undefined {
  if (job?.status !== "completed" || job.result?.exit_code !== 0 || job.result.output_truncated)
    return;
  const prefix = "AEDE_LYRICS_RESULT ";
  const line = job.result.stdout
    .split("\n")
    .reverse()
    .find((row) => row.startsWith(prefix));
  if (!line) return;
  try {
    const value = JSON.parse(line.slice(prefix.length)) as LyricsResult;
    if (value.status === "written" || value.status === "missing" || value.status === "instrumental")
      return value;
    if (
      value.status === "choose" &&
      Array.isArray(value.versions) &&
      value.versions.length >= 1 &&
      value.versions.length <= 20 &&
      value.versions.every(
        (row) =>
          row &&
          Number.isSafeInteger(row.id) &&
          row.id > 0 &&
          typeof row.album === "string" &&
          row.album.length <= 320 &&
          Number.isSafeInteger(row.duration_secs) &&
          row.duration_secs >= 1 &&
          row.duration_secs <= 86400 &&
          (row.first_cue_ms === undefined ||
            (Number.isSafeInteger(row.first_cue_ms) &&
              row.first_cue_ms >= 0 &&
              row.first_cue_ms <= (row.duration_secs + 4) * 1000)),
      ) &&
      new Set(value.versions.map((row) => row.id)).size === value.versions.length
    )
      return value;
  } catch {
    // A partial stdout line never admits a download.
  }
}
