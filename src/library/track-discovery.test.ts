import { expect, it } from "vitest";
import { playbackSelection } from "./playback-selection";
import { confirmedDiscoveryTracks, parseTrackDiscovery } from "./track-discovery";

const seed = "track:@phemios/local/seed";
const row = {
  reference: "track:@phemios/local/one",
  title: "One",
  release: "release:@phemios/local/album",
  album_title: "Album",
  artist_name: "Artist",
  duration_ms: 2000,
  number: 1,
  album_total: 2,
  reasons: [{ kind: "credit", role: "mix", name: "Camille" }],
};

it("binds every recommendation and its reason to the requested library", () => {
  expect(parseTrackDiscovery({ reference: seed, items: [row] }, seed)).toEqual([row]);
  for (const item of [
    { ...row, reference: seed },
    { ...row, release: "release:@phemios/server/album" },
    { ...row, reference: "track:@phemios/server/one" },
    { ...row, reasons: [{ kind: "tempo", seed_bpm: 118, bpm: null }] },
  ])
    expect(() => parseTrackDiscovery({ reference: seed, items: [item] }, seed)).toThrow();
});

it("admits a standalone musical suggestion even if the server adds playback-like metadata", () => {
  const item = { ...row, release: null };
  const items = parseTrackDiscovery({ reference: seed, items: [{ ...item, radio: null }] }, seed);
  expect(playbackSelection({ items }, [], [])[0]?.reference).toBe(item.reference);
});

it("adds the checked order or refuses the entire selection if a suggestion disappeared", () => {
  const other = { ...row, reference: "track:@phemios/local/two" };
  const confirmed = parseTrackDiscovery({ reference: seed, items: [other, row] }, seed);
  expect(confirmedDiscoveryTracks(confirmed, [row.reference, other.reference])).toEqual([
    row,
    other,
  ]);
  expect(() =>
    confirmedDiscoveryTracks(confirmed.slice(0, 1), [row.reference, other.reference]),
  ).toThrow("Les suggestions ont changé.");
});
