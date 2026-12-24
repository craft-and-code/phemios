import { expect, it } from "vitest";
import {
  artistAlbumPreviews,
  artistDiscography,
  featuredArtistAlbums,
  artistPresentationImage,
  readArtistPreviewAlbums,
  type ArtistAlbumOrder,
} from "./artist-presentation";
import type { ArtistView } from "./tool-preferences";
import type { Album, Artist } from "./types";
const artist = { reference: "artist:main" } as Artist;
const album = (reference: string, year: number | null, title = reference): Album => ({
  reference,
  year,
  title,
  artist: artist.reference,
  compilation: false,
  tags: [],
});
it("retains the full chronological principal discography and excludes guest-only appearances", () => {
  const rows = [
    album("later", 2020),
    album("undated", null),
    album("first", 1980),
    { ...album("guest", 1970), artist: "artist:other", contributors: [artist.reference] },
  ];
  expect(artistDiscography(artist, rows).map((row) => row.reference)).toEqual([
    "first",
    "later",
    "undated",
  ]);
  expect(rows.map((row) => row.reference)).toEqual(["later", "undated", "first", "guest"]);
});

it("uses the chosen artist album order, with two cards and up to three editorial previews", () => {
  const rows = [
    album("debut", 1970),
    { ...album("first", 1980), rating: 5, addedAt: 30 },
    { ...album("early", 2024), releaseDate: "2024-01", favourite: true, rating: 2 },
    { ...album("late", 2024), releaseDate: "2024-07", rating: 4, addedAt: 10 },
    { ...album("unknown", null), addedAt: 20 },
  ];
  const counts = new Map([
    ["first", 3],
    ["late", 0],
    ["unknown", 1],
  ]);
  const refs = (order: ArtistAlbumOrder, view: ArtistView = "discography") =>
    artistAlbumPreviews(rows, {
      order,
      view,
      locale: "fr",
      seed: 1,
      visits: (row) => counts.get(row.reference),
    }).map(({ reference }) => reference);
  expect(refs("newest")).toEqual(["late", "early"]);
  expect(refs("newest", "editorial")).toEqual(["first", "early", "late"]);
  expect(refs("oldest", "editorial")).toEqual(["debut", "first", "early"]);
  expect(refs("recently-added")).toEqual(["first", "unknown"]);
  expect(refs("top-rated")).toEqual(["first", "late"]);
  expect(refs("favourites")).toEqual(["early", "first"]);
  expect(refs("least-listened", "editorial")).toEqual(["late", "unknown", "first"]);
  expect(refs("automatic")).toEqual(["first", "late"]);
  expect(refs("automatic", "editorial")).toEqual(["debut", "first", "early"]);
  expect(rows.map(({ reference }) => reference)).toEqual([
    "debut",
    "first",
    "early",
    "late",
    "unknown",
  ]);
});

it("shuffles by stable album identity while the current artist view is open", () => {
  const rows = Array.from({ length: 10 }, (_, index) => album(`release:${index}`, 2000));
  const order = (seed: number, albums = rows) =>
    artistAlbumPreviews(albums, { view: "editorial", order: "random", locale: "fr", seed }).map(
      ({ reference }) => reference,
    );
  const first = order(1);
  expect(new Set(first).size).toBe(3);
  expect(order(1, [...rows].reverse())).toEqual(first);
  expect(
    new Set(Array.from({ length: 10 }, (_, seed) => order(seed).join("|"))).size,
  ).toBeGreaterThan(1);
});

it("features only the owner's highest ratings with favourites breaking equal notes", () => {
  const rows = [
    album("first", 1980),
    { ...album("favourite", 1990), rating: 4, favourite: true },
    { ...album("best", 2010), rating: 5 },
    { ...album("same", 2000), rating: 4 },
  ];
  expect(featuredArtistAlbums(rows).map((row) => row.reference)).toEqual(["best", "favourite"]);
  expect(
    featuredArtistAlbums(rows.map(({ rating: _rating, favourite: _favourite, ...row }) => row)).map(
      (row) => row.reference,
    ),
  ).toEqual(["first", "favourite"]);
});
it("prefers available cover art when no album is rated and never fabricates a second album", () => {
  const rows = [
    { ...album("bare", 1980), favourite: true },
    { ...album("cover", 1990), cover: true },
    { ...album("cover-favourite", 2000), cover: true, favourite: true },
  ];
  expect(featuredArtistAlbums(rows).map((row) => row.reference)).toEqual([
    "cover-favourite",
    "cover",
  ]);
  expect(featuredArtistAlbums([rows[0]!])).toEqual([rows[0]]);
  expect(featuredArtistAlbums([])).toEqual([]);
});

it("prefers resident panoramic art for rows while retaining portraits for cards and all fallbacks", () => {
  const artwork = {
    background: "cached-panorama",
    portrait: "cached-portrait",
    banner: "cached-banner",
  };
  expect(artistPresentationImage("editorial", (kind) => artwork[kind])).toBe("cached-panorama");
  expect(artistPresentationImage("discography", (kind) => artwork[kind])).toBe("cached-portrait");
  expect(
    artistPresentationImage("editorial", (kind) =>
      kind === "background" ? undefined : artwork[kind],
    ),
  ).toBe("cached-portrait");
  expect(
    artistPresentationImage("discography", (kind) =>
      kind === "portrait" ? undefined : artwork[kind],
    ),
  ).toBe("cached-panorama");
  for (const view of ["editorial", "discography"] as const) {
    expect(
      artistPresentationImage(view, (kind) => (kind === "banner" ? artwork.banner : undefined)),
    ).toBe("cached-banner");
    expect(artistPresentationImage(view, () => undefined)).toBeUndefined();
  }
});

it("finds the artist's own albums beyond the first window without reading unrelated cached albums", async () => {
  const related = [
    album("new", 2005),
    { ...album("guest", 1980), artist: "artist:other" },
    album("old", 1984),
  ];
  const offsets: number[] = [];
  const albums = await readArtistPreviewAlbums(
    artist.reference,
    2,
    async (offset, limit) => {
      offsets.push(offset);
      return { items: related.slice(offset, offset + limit), total: related.length };
    },
    () => true,
  );
  expect(offsets).toEqual([0, 2]);
  expect(albums?.map(({ reference }) => reference)).toEqual(["old", "new"]);
});

it("does not fetch another page after the visible card has been retired", async () => {
  let visible = true;
  const offsets: number[] = [];
  const albums = await readArtistPreviewAlbums(
    artist.reference,
    2,
    async (offset) => {
      offsets.push(offset);
      visible = false;
      return { items: [album("partial", 1984)], total: 60 };
    },
    () => visible,
  );
  expect(albums).toBeUndefined();
  expect(offsets).toEqual([0]);
});

it("uses the background for artist thumbnails only while their portrait is absent", async () => {
  const { artistThumbnailImage } = await import("./artist-presentation");
  const images: { portrait?: string; background?: string } = { background: "background-image" };
  expect(artistThumbnailImage((kind) => images[kind])).toBe("background-image");
  images.portrait = "portrait-image";
  expect(artistThumbnailImage((kind) => images[kind])).toBe("portrait-image");
  expect(artistThumbnailImage(() => undefined)).toBeUndefined();
});
