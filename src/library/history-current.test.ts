import { afterEach, expect, it } from "vitest";
import { changeLanguage } from "../i18n";
import { currentHistoryListen, historyCardLabel } from "./history-current";
import type { AccountSession } from "./server";
const session: AccountSession = {
  server: "http://127.0.0.1:8787",
  account: { id: "listener", username: "listener", role: "user" },
};
const item = {
  reference: "track:first",
  title: "First",
  artist: "Artist",
  album: null,
  number: 1,
  albumTotal: 1,
};
afterEach(() => changeLanguage("fr"));
it("shows the actual active owner's output without waiting for a saved visit", () => {
  expect(currentHistoryListen({ item, owner: session, session, status: "playing" })).toBe(item);
  expect(currentHistoryListen({ item, owner: session, session, status: "paused" })).toBe(item);
});
it("never exposes another owner's current track, signed-out output or completed visits as active", () => {
  const input = { item, owner: session, session, status: "playing" };
  expect(currentHistoryListen({ ...input, session: undefined })).toBeUndefined();
  expect(currentHistoryListen({ ...input, owner: { ...session } })).toBeUndefined();
  expect(currentHistoryListen({ ...input, status: "ended" })).toBeUndefined();
});
it.each([
  { language: "fr" as const, playing: "Écoute en cours", paused: "En pause" },
  { language: "en" as const, playing: "Currently listening", paused: "Paused" },
])("names a paused card and its resumed listening in $language", (expected) => {
  changeLanguage(expected.language);
  expect(historyCardLabel(false)).toBe(expected.playing);
  expect(historyCardLabel(true)).toBe(expected.paused);
  expect(historyCardLabel(false)).toBe(expected.playing);
});
