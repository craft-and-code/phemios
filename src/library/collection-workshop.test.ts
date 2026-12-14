import { expect, it } from "vitest";
import { randomWorkshopTrack, workshopDraw, workshopExpression } from "./collection-workshop";
import { parseCatalogTrack } from "./track-page";

const tracks = Array.from({ length: 14 }, (_, index) =>
  parseCatalogTrack({
    reference: `track:track-${index}`,
    title: `Track ${index}`,
    release: null,
    album_title: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    duration_ms: null,
    analysis_available: false,
    spectrum_available: false,
  }),
);

it("uses complete musical criteria without saving the sample or the track goal", () => {
  expect(workshopExpression("favourites", "Jazz", "1970")).toBe(
    'year:1970..1979 AND loved:true AND genre:="Jazz"',
  );
  expect(workshopExpression("unplayed", "", "")).toBe("played:0..0");
  expect(workshopExpression("all", "", "")).toBe('""');
});

it("draws just one displayed unselected track and requires a real choice", () => {
  const [first, second, third] = tracks;
  const kept = new Map([[first!.reference, first!]]);
  expect(randomWorkshopTrack(tracks.slice(0, 3), kept, () => 0)).toBe(second);
  expect(randomWorkshopTrack(tracks.slice(0, 3), kept, () => 0.99)).toBe(third);
  expect(randomWorkshopTrack(tracks.slice(0, 2), kept, () => 0.99)).toBeUndefined();
});

it("replaces a fully kept gallery with only the unselected tracks available", () => {
  const previous = tracks.slice(0, 10);
  const page = tracks.slice(0, 12);
  const kept = new Map(previous.map((track) => [track.reference, track]));
  const next = workshopDraw(page, previous, kept, () => 0.5);
  expect(next).toEqual(tracks.slice(10, 12));
  expect(kept.size).toBe(10);
});

it("fills the positions of kept tracks without displacing other cards", () => {
  const previous = tracks.slice(0, 10);
  const kept = new Map([previous[1]!, previous[6]!].map((track) => [track.reference, track]));
  const next = workshopDraw(tracks, previous, kept, () => 0.999);
  expect(next).toEqual([
    previous[0],
    tracks[10],
    ...previous.slice(2, 6),
    tracks[11],
    ...previous.slice(7),
  ]);
});

it("offers distinct albums first and keeps already shown albums behind new ones", () => {
  const previous = [{ ...tracks[13]!, release: "release:old" }];
  const page = tracks.slice(0, 7).map((track, index) => ({
    ...track,
    release:
      ["release:a", "release:a", "release:old", "release:b", "release:b"][index] ?? "release:c",
  }));
  const next = workshopDraw(page, previous, new Map(), () => 0.999);
  expect(next[0]).toBe(previous[0]);
  expect(next.slice(1, 5).map((track) => track.release)).toEqual([
    "release:a",
    "release:b",
    "release:c",
    "release:old",
  ]);
  expect(next).toHaveLength(8);
  expect(new Set(next.map((track) => track.reference)).size).toBe(8);
});
