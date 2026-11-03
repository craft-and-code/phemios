import { expect, it } from "vitest";
import {
  readTagPreferences,
  setTagExcluded,
  suggestionVocabulary,
  rememberEnteredTags,
} from "./tag-preferences";
import type { AccountSession } from "./server";
const session: AccountSession = {
  server: "https://music.example",
  account: { id: "one", username: "Listener", role: "user" },
};
function store() {
  let raw: string | null = null;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
  };
}
it("removes autocomplete suggestions without removing existing tags, isolated by account and server", () => {
  const storage = store();
  setTagExcluded(storage, session, "Músic", true);
  expect(suggestionVocabulary(["music", "singer"], readTagPreferences(storage), session)).toEqual([
    "singer",
  ]);
  expect(
    suggestionVocabulary(["music"], readTagPreferences(storage), {
      ...session,
      server: "https://other.example",
    }),
  ).toEqual(["music"]);
  expect(
    suggestionVocabulary(["music"], readTagPreferences(storage), {
      ...session,
      account: { ...session.account, id: "two" },
    }),
  ).toEqual(["music"]);
  setTagExcluded(storage, session, "music", false);
  expect(suggestionVocabulary(["music"], readTagPreferences(storage), session)).toEqual(["music"]);
});
it("preserves corrupt preferences and reports refused writes", () => {
  expect(() => readTagPreferences({ getItem: () => "{broken" })).toThrow();
  expect(() =>
    setTagExcluded(
      {
        getItem: () => null,
        setItem: () => {
          throw Error("read only");
        },
      },
      session,
      "music",
      true,
    ),
  ).toThrow("read only");
});
it("keeps managed-local exclusions across ephemeral port changes without sharing them with remote accounts", () => {
  const storage = store(),
    local = { ...session, server: "http://127.0.0.1:50001" };
  setTagExcluded(storage, local, "music", true, "local");
  const entries = readTagPreferences(storage);
  expect(
    suggestionVocabulary(
      ["music"],
      entries,
      { ...local, server: "http://127.0.0.1:50002" },
      "local",
    ),
  ).toEqual([]);
  expect(suggestionVocabulary(["music"], entries, local, "server")).toEqual(["music"]);
});

it("keeps deleted vocabulary absent until explicitly entered again, without restoring other tags or owners", () => {
  const storage = store();
  setTagExcluded(storage, session, "music", true);
  setTagExcluded(storage, session, "singer", true);
  rememberEnteredTags(storage, { ...session, account: { ...session.account, id: "other" } }, [
    "music",
  ]);
  expect(suggestionVocabulary(["music", "singer"], readTagPreferences(storage), session)).toEqual(
    [],
  );
  rememberEnteredTags(storage, session, ["Músic"]);
  expect(suggestionVocabulary(["music", "singer"], readTagPreferences(storage), session)).toEqual([
    "music",
  ]);
});

it("retains a natural/custom suggestion order through suppression and explicit re-entry", async () => {
  const { setTagOrder } = await import("./tag-preferences");
  const storage = store();
  const vocabulary = ["Tag 10", "Tag 2", "Album", "Live"];
  expect(suggestionVocabulary(vocabulary, [], session)).toEqual([
    "Album",
    "Live",
    "Tag 2",
    "Tag 10",
  ]);
  setTagOrder(storage, session, ["Live", "Tag 10", "Album", "Tag 2"]);
  expect(suggestionVocabulary(vocabulary, readTagPreferences(storage), session)).toEqual([
    "Live",
    "Tag 10",
    "Album",
    "Tag 2",
  ]);
  setTagExcluded(storage, session, "live", true);
  expect(suggestionVocabulary(vocabulary, readTagPreferences(storage), session)).toEqual([
    "Tag 10",
    "Album",
    "Tag 2",
  ]);
  rememberEnteredTags(storage, session, ["Live"]);
  expect(suggestionVocabulary(vocabulary, readTagPreferences(storage), session)[0]).toBe("Live");
});
it("keeps unknown retained order and isolates manual ordering across owners and local port changes", async () => {
  const { setTagOrder } = await import("./tag-preferences");
  const storage = store();
  const local = { ...session, server: "http://127.0.0.1:50001" };
  setTagOrder(storage, local, ["Live", "Unknown", "Album"], "local");
  setTagOrder(storage, local, ["Album", "Live"], "local");
  expect(
    suggestionVocabulary(
      ["Unknown", "Live", "Album"],
      readTagPreferences(storage),
      { ...local, server: "http://127.0.0.1:50002" },
      "local",
    ),
  ).toEqual(["Album", "Live", "Unknown"]);
  expect(suggestionVocabulary(["Live", "Album"], readTagPreferences(storage), session)).toEqual([
    "Album",
    "Live",
  ]);
});

it("keeps the confirmed order when storage fails and preserves malformed saved orders", async () => {
  const { createTagPreferences } = await import("./tag-preferences");
  let raw: string | null = null,
    blocked = false;
  const memory = {
    getItem: () => raw,
    setItem: (_key: string, next: string) => {
      if (blocked) throw Error("read only");
      raw = next;
    },
  };
  const preferences = createTagPreferences(memory);
  preferences.order(session, ["Live", "Album"]);
  const before = raw;
  blocked = true;
  preferences.order(session, ["Album", "Live"]);
  expect(raw).toBe(before);
  expect(preferences.error()).toContain("read only");
  expect(suggestionVocabulary(["Album", "Live"], preferences.entries(), session)).toEqual([
    "Live",
    "Album",
  ]);
  const malformed = JSON.stringify([{ scope: "fixture", tags: [], order: ["Live", "live"] }]);
  expect(() => readTagPreferences({ getItem: () => malformed })).toThrow("illisibles");
});
