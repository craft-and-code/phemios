import type { AccountSession } from "./server";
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

/** The selected account can reset its own history on either Aède source. */
export function historyResetAllowed(owner: AccountSession | undefined) {
  return owner?.account.role === "user" || owner?.account.role === "admin";
}
