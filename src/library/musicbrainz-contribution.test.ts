import { expect, it } from "vitest";
import {
  musicBrainzCreditCandidates,
  musicBrainzEditor,
  musicBrainzEditNote,
} from "./musicbrainz-contribution";

it("routes to the exact edition or recording editor without data in the URL", () => {
  const id = "12345678-1234-4234-8234-123456789abc";
  expect(musicBrainzEditor("release", id)).toBe(
    `https://musicbrainz.org/release/${id}/edit-relationships`,
  );
  expect(musicBrainzEditor("recording", id)).toBe(`https://musicbrainz.org/recording/${id}/edit`);
  expect(musicBrainzEditor("release", `${id}?x=1`)).toBeUndefined();
  expect(musicBrainzEditor("recording", null)).toBeUndefined();
});

it("copies only selected local candidates and their explicit source", () => {
  const lines = musicBrainzCreditCandidates([
    { name: "Alex", role: "keyboard", source: "tags" },
    { name: "Alex", role: "keyboard", source: "tags" },
    { name: "Morgan", role: "producer", source: "manual" },
    { name: "Morgan", role: "producer", source: "musicbrainz" },
    { name: "Taylor", role: "composer", source: "tags" },
    { name: "Camille", role: "guitar", source: "musicbrainz" },
  ]);
  expect(lines).toEqual(["Alex — Claviers"]);
  expect(musicBrainzEditNote(lines, " Livret, p. 4 ")).toBe(
    "- Alex — Claviers\nSource : Livret, p. 4",
  );
  expect(musicBrainzEditNote([], "")).toBe("");
});
