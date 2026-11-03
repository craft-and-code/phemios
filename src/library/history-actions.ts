import type { HistoryRow } from "./personal-reads";
/** History visits retain their underlying playback identity independently of album membership. */
export function historyTrackAction(
  row: Pick<HistoryRow, "track" | "release" | "error"> &
    Partial<Pick<HistoryRow, "position_ms" | "completed">>,
) {
  return {
    href: `#/track/${encodeURIComponent(row.track)}`,
    reference: row.track,
    positionMs:
      row.completed === true ||
      !Number.isSafeInteger(row.position_ms) ||
      (row.position_ms ?? 0) < 0 ||
      (row.position_ms ?? 0) > 31_536_000_000
        ? 0
        : (row.position_ms ?? 0),
    disabled: !!row.error,
  };
}
