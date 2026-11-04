import { expect, it } from "vitest";
import { artistCatalogue, artistDiscography } from "./artist-catalogue";
import type { Artist, Album } from "./types";
import type { MissingAlbum } from "./missing";
const artist: Artist = {
  reference: "artist:guest",
  name: "Guest",
  genre: "",
  country: null,
  biography: "",
  artwork: false,
};
const album: Album = {
  reference: "release:one",
  artist: "artist:band",
  title: "First",
  year: 2000,
  compilation: false,
  tags: [],
  contributors: [artist.reference],
};
it("features credited albums for a musician who has no principal discography", () => {
  const selection = artistCatalogue(artist, [album]);
  expect(selection.featured).toEqual([album]);
  expect(selection.credited).toBe(true);
});
it("keeps principal albums separate from appearances and respects edition references", () => {
  const own = { ...album, reference: "release:own", artist: artist.reference };
  const selection = artistCatalogue(artist, [album, own]);
  expect(selection.featured).toEqual([own]);
  expect(selection.appearances).toEqual([album]);
  expect(
    artistCatalogue({ ...artist, releaseRefs: [album.reference] }, [{ ...album, contributors: [] }])
      .featured,
  ).toHaveLength(1);
  expect(artistCatalogue(artist, [{ ...album, contributors: [] }]).featured).toHaveLength(0);
});

it("keeps missing studio albums while filtering owned publication types, respecting hidden decisions and artist scope", () => {
  const own = ["album", "ep", "single"].map((releaseCategory) => ({
    ...album,
    reference: `release:${releaseCategory}`,
    artist: artist.reference,
    releaseCategory: releaseCategory as "album" | "ep" | "single",
  }));
  const missing: MissingAlbum = {
    artist: artist.reference,
    artist_name: artist.name,
    title: "Missing studio album",
    year: 2025,
    release_group: "12345678-1234-1234-1234-123456789abc",
    set_aside: false,
    source: "musicbrainz",
    url: "https://musicbrainz.org/release-group/12345678-1234-1234-1234-123456789abc",
  };
  const claims = [missing, { ...missing, set_aside: true }, { ...missing, artist: "artist:other" }];
  for (const category of [undefined, "album", "ep", "single", "live"] as const) {
    const selection = artistDiscography(artist, own, claims, true, category);
    expect(selection.selected.map((edition) => edition.releaseCategory)).toEqual(
      category === undefined ? ["album", "ep", "single"] : category === "live" ? [] : [category],
    );
    expect(selection.missing).toEqual([missing]);
    expect(selection.showMissing).toBe(true);
    expect(artistDiscography(artist, own, claims, false, category).missing).toEqual([]);
  }
  expect(artistDiscography(artist, [album], claims, true).missing).toEqual([]);
  expect(artistDiscography(artist, [album], claims, true).showMissing).toBe(false);
});
