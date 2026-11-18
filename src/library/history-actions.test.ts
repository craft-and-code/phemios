import { expect, it } from "vitest";
import { historyResetAllowed, historyTrackAction } from "./history-actions";
it("opens and plays the visited track rather than its album, including albumless visits", () => {
  for (const release of ["release:album", null]) {
    expect(historyTrackAction({ track: "track:@phemios/local/song", release })).toEqual({
      href: "#/track/track%3A%40phemios%2Flocal%2Fsong",
      reference: "track:@phemios/local/song",
      positionMs: 0,
      disabled: false,
    });
  }
});
it("retains unavailable visit identity while disabling replay", () => {
  expect(
    historyTrackAction({ track: "track:missing", release: null, error: "Unavailable" }).disabled,
  ).toBe(true);
});

it("resumes the saved source position instead of confusing it with elapsed listening", () => {
  const row = {
    track: "track:one",
    release: null,
    ms_played: 100,
    completed: false,
    position_ms: 90100,
  };
  expect(historyTrackAction(row).positionMs).toBe(90100);
  expect(historyTrackAction({ ...row, completed: true }).positionMs).toBe(0);
  expect(historyTrackAction({ ...row, position_ms: null }).positionMs).toBe(0);
});

it("allows the selected local listener or administrator to clear their history without a remote session", () => {
  const session = {
    server: "http://127.0.0.1:3210",
    account: { id: "owner", username: "listener", role: "user" },
  };
  expect(historyResetAllowed(session)).toBe(true);
  expect(historyResetAllowed({ ...session, account: { ...session.account, role: "admin" } })).toBe(
    true,
  );
  expect(
    historyResetAllowed({ ...session, account: { ...session.account, role: "auditor" } }),
  ).toBe(false);
  expect(historyResetAllowed(undefined)).toBe(false);
});
