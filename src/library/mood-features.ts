import type { Job } from "./jobs";
/** Confirmed native extraction progress; counts never estimate the remaining work. */
export interface FeatureProgress {
  phase:
    | ""
    | "analyzing"
    | "waiting_for_playback"
    | "finished"
    | "credits"
    | "enrichment"
    | "portraits"
    | "fingerprint"
    | "eac"
    | "integrity";
  done: number;
  total: number;
  analyzed: number;
  reused: number;
  failed: number;
}
/** Legacy task replies omit progress; malformed new progress must not become a success indicator. */
export function validFeatureProgress(raw: unknown): raw is FeatureProgress | undefined {
  if (raw === undefined) return true;
  const row = raw as FeatureProgress;
  return (
    !!row &&
    [
      "",
      "analyzing",
      "waiting_for_playback",
      "finished",
      "credits",
      "enrichment",
      "portraits",
      "fingerprint",
      "eac",
      "integrity",
    ].includes(row.phase) &&
    [row.done, row.total, row.analyzed, row.reused, row.failed].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    (row.phase === "fingerprint" ||
      row.phase === "portraits" ||
      row.phase === "eac" ||
      (row.phase === "integrity" && row.total <= 200_000) ||
      row.total <= 16_384) &&
    row.done <= row.total &&
    row.analyzed + row.reused + row.failed === row.done
  );
}

type MoodTask = Pick<Job, "task_id" | "status" | "progress">;

/** Choose which mood result window to refresh when an extraction changes. */
export function moodRefreshForJob(
  previous: MoodTask | undefined,
  next: MoodTask | undefined,
  offset: number,
): "first-page" | "current-page" | undefined {
  if (previous?.task_id !== next?.task_id || previous?.status !== next?.status) return "first-page";
  const available = (progress: FeatureProgress | undefined) =>
    (progress?.analyzed ?? 0) + (progress?.reused ?? 0);
  if (!offset && available(next?.progress) > available(previous?.progress)) return "current-page";
}
