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
