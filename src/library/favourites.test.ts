import { expect, it } from "vitest";
import { favouriteAlbums } from "./favourites";
import type { Album } from "./types";
import type { Annotation } from "./server";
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
    year: 2001,
    compilation: false,
    tags: [],
    contributors: ["artist:a"],
  },
  { reference: "release:c", artist: null, title: "C", year: 2002, compilation: true, tags: [] },
];
const loved = (reference: string): Annotation => ({
  reference,
  loved: true,
  rating: null,
  note: null,
  tags: [],
});
it("selects direct album hearts once while retaining artist hearts independently", () => {
  expect(
    favouriteAlbums(albums, {
      "artist:a": loved("artist:a"),
      "release:a": loved("release:a"),
      "release:c": loved("release:c"),
    }),
  ).toEqual([albums[0], albums[2]]);
});
it("keeps supporting credits and ratings separate from favourites", () => {
  expect(
    favouriteAlbums(albums, { "artist:a": { ...loved("artist:a"), loved: false, rating: 5 } }),
  ).toEqual([]);
});

it("lists favourite artists themselves without inheriting favourites from their albums", async () => {
  const { favouriteArtists } = await import("./favourites");
  const artists = [
    { reference: "artist:a", name: "A" },
    { reference: "artist:b", name: "B" },
  ];
  expect(
    favouriteArtists(artists, { "artist:a": loved("artist:a"), "release:b": loved("release:b") }),
  ).toEqual([artists[0]]);
});
it("asks Aède for directly loved tracks and keeps search text literal", async () => {
  const { favouriteTrackExpression } = await import("./favourites");
  expect(favouriteTrackExpression("  ")).toBe("track.loved:true");
  expect(favouriteTrackExpression("Live OR loved:false")).toBe(
    'track.loved:true "Live OR loved:false"',
  );
});

it("does not expand an artist heart to albums without their own heart", () => {
  expect(favouriteAlbums(albums, { "artist:a": loved("artist:a") })).toEqual([]);
});
