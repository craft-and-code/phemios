import { expect, it } from "vitest";
import { albumRating, ratedAlbums } from "./rated";
import type { Album } from "./types";
import type { Annotation } from "./server";
it("selects directly rated editions without inheriting personnel ratings", () => {
  const albums: Album[] = [
    {
      reference: "release:a",
      artist: "artist:a",
      title: "A",
      year: 2000,
      compilation: false,
      tags: [],
    },
    {
      reference: "release:b",
      artist: "artist:b",
      title: "B",
      year: 2000,
      compilation: false,
      tags: [],
      contributors: ["artist:a"],
    },
    { reference: "release:c", artist: null, title: "C", year: 2000, compilation: true, tags: [] },
  ];
  const value = (reference: string, rating: number): Annotation => ({
    reference,
    rating,
    loved: false,
    tags: [],
    note: null,
  });
  const annotations = {
    "artist:a": value("artist:a", 4),
    "release:a": value("release:a", 5),
    "release:c": value("release:c", 2),
  };
  expect(ratedAlbums(albums, annotations, 1)).toEqual([albums[0], albums[2]]);
  expect(ratedAlbums(albums, annotations, 3)).toEqual([albums[0]]);
  expect(albumRating(albums[0]!, annotations)).toBe(5);
  expect(ratedAlbums(albums, annotations, 2, 4)).toEqual([albums[2]]);
  expect(ratedAlbums(albums, annotations, 5, 5)).toEqual([albums[0]]);
  expect(ratedAlbums(albums, annotations, 4, 2)).toEqual([]);
});

it("keeps an album rating independent of stronger artist ratings", () => {
  const album: Album = {
    reference: "release:a",
    artist: "artist:a",
    title: "A",
    year: null,
    compilation: false,
    tags: [],
  };
  const annotation = (reference: string, rating: number): Annotation => ({
    reference,
    rating,
    loved: false,
    tags: [],
    note: null,
  });
  expect(albumRating(album, { "artist:a": annotation("artist:a", 4) })).toBe(0);
  expect(
    albumRating(album, {
      "artist:a": annotation("artist:a", 5),
      "release:a": annotation("release:a", 4),
    }),
  ).toBe(4);
  expect(albumRating({ ...album, artist: null }, { "artist:a": annotation("artist:a", 5) })).toBe(
    0,
  );
});
it("lists directly rated artists without borrowing an album's rating", async () => {
  const { ratedArtists } = await import("./rated");
  const rows = [
    { reference: "artist:a", name: "A" },
    { reference: "artist:b", name: "B" },
  ];
  const value = (reference: string, rating: number): Annotation => ({
    reference,
    rating,
    loved: false,
    tags: [],
    note: null,
  });
  expect(
    ratedArtists(
      rows,
      { "artist:a": value("artist:a", 3), "release:b": value("release:b", 5) },
      2,
      4,
    ),
  ).toEqual([rows[0]]);
});
it("keeps track ratings owner-query scoped and search text literal", async () => {
  const { ratedTrackExpression } = await import("./rated");
  expect(ratedTrackExpression("Live OR rating:1", 2, 4)).toBe(
    'rating:>=2 rating:<=4 "Live OR rating:1"',
  );
  expect(ratedTrackExpression("  ", 1, 5)).toBe("rating:>=1 rating:<=5");
});

it("does not project an artist's rating onto an unrated or differently rated album", () => {
  const album: Album = {
    reference: "release:one",
    artist: "artist:one",
    title: "One",
    year: null,
    compilation: false,
    tags: [],
  };
  const artist: Annotation = {
    reference: "artist:one",
    rating: 5,
    loved: false,
    note: null,
    tags: [],
  };
  expect(albumRating(album, { "artist:one": artist })).toBe(0);
  expect(ratedAlbums([album], { "artist:one": artist }, 1)).toEqual([]);
  expect(
    albumRating(album, {
      "artist:one": artist,
      "release:one": { ...artist, reference: "release:one", rating: 2 },
    }),
  ).toBe(2);
});
