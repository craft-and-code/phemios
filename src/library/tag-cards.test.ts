import { expect, it } from "vitest";
import { cachedTagCard, parseTagCard } from "./tag-cards";
import { taggedEntries, taggedTrackWindow } from "./tag-catalog";
it("keeps every tagged artist album and track in the same result window, including missing cache entries", async () => {
  const rows = [
    "artist:@phemios/server/singer",
    "release:@phemios/server/album",
    "track:@phemios/server/title",
  ].map((reference) => ({ reference, tags: ["music"], note: null, rating: null, loved: false }));
  const entries = taggedEntries(rows, "music", "");
  const cards = await taggedTrackWindow(
    entries.map((row) => row.reference),
    0,
    async (reference) => parseTagCard({ reference, name: "Resolved" }, reference),
  );
  expect(cards).toHaveLength(3);
  expect(cards.map((row) => row.reference)).toEqual(rows.map((row) => row.reference));
  expect(cachedTagCard(rows[0]!.reference, [], [])).toBeUndefined();
  expect(
    parseTagCard({ reference: rows[0]!.reference, name: "Singer" }, rows[0]!.reference).label,
  ).toBe("Singer");
  expect(() =>
    parseTagCard({ reference: "artist:other", name: "Other" }, rows[0]!.reference),
  ).toThrow();
});

it("does not fabricate artist album or track cards for other valid annotated entity kinds", () => {
  for (const kind of ["recording", "work", "release_group", "genre"]) {
    const reference = `${kind}:@phemios/local/fixture`;
    expect(cachedTagCard(reference, [], [])).toBeUndefined();
    expect(() => parseTagCard({ reference, name: "Retained target" }, reference)).toThrow(
      "Élément tagué indisponible.",
    );
  }
});

it("shows the tagged track's own source format with its release year", () => {
  const reference = "track:example";
  const row = {
    reference,
    title: "Example",
    release: "release:edition",
    properties: { codec: "flac", container: "flac", sample_rate: 44100, bit_depth: 16 },
  };
  expect(parseTagCard({ ...row, album_year: 2004 }, reference)).toMatchObject({
    audioFormat: "2004 · FLAC · 44,1 kHz / 16 bits",
    cover: "release:edition",
  });
  expect(parseTagCard(row, reference).audioFormat).toBe("FLAC · 44,1 kHz / 16 bits");
});
