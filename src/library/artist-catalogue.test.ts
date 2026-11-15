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

it("preserves the artist's principal discography on a page of guest releases", () => {
  const selection = artistDiscography({ ...artist, principalReleaseCount: 1 }, [album], [], true);
  expect(selection.credited).toBe(false);
  expect(selection.featured).toEqual([]);
  expect(selection.participations).toEqual([album]);
  expect(selection.showMissing).toBe(true);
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

it("separates credited compilations from other appearances without duplicating a guest-only discography", () => {
  const compilation = {
    ...album,
    reference: "release:compilation",
    artist: null,
    compilation: true,
  };
  const typed = { ...album, reference: "release:typed", releaseCategory: "compilation" as const };
  const selection = artistCatalogue(artist, [album, compilation, typed]);
  expect(selection.participations).toEqual([album]);
  expect(selection.compilations).toEqual([compilation, typed]);
  expect(selection.featured).toEqual([album]);
  expect(artistCatalogue(artist, [compilation]).featured).toEqual([]);
  expect(
    artistCatalogue({ ...artist, reference: "artist:unrelated" }, [compilation]).compilations,
  ).toEqual([]);
});

it("moves a principal artist's compilations to the separate section without hiding missing studio claims", () => {
  const own = { ...album, reference: "release:own", artist: artist.reference };
  const compilation = { ...own, reference: "release:anthology", compilation: true };
  const selection = artistCatalogue(artist, [compilation, own]);
  expect(selection.principal).toEqual([compilation, own]);
  expect(selection.featured).toEqual([own]);
  expect(selection.compilations).toEqual([compilation]);
  expect(selection.credited).toBe(false);
  expect(artistDiscography(artist, [compilation, own], [], true).showMissing).toBe(true);
});
it("retains participation order and distinct identities for a flat grid", () => {
  const other = { ...album, reference: "release:other", artist: "artist:other-band" };
  const second = { ...album, reference: "release:two" };
  expect(artistCatalogue(artist, [album, other, second]).participations).toEqual([
    album,
    other,
    second,
  ]);
});

it("separates owned Live editions without reclassifying a guest appearance or missing claims", () => {
  const own = { ...album, reference: "release:own", artist: artist.reference };
  const live = { ...own, reference: "release:live", releaseCategory: "live" as const };
  const guest = { ...album, reference: "release:guest-live", releaseCategory: "live" as const };
  const all = artistDiscography(artist, [own, live, guest], [], true);
  expect(all.editions).toEqual([own]);
  expect(all.concerts).toEqual([live]);
  expect(all.participations).toEqual([guest]);
  const filtered = artistDiscography(artist, [own, live, guest], [], true, "live");
  expect(filtered.editions).toEqual([]);
  expect(filtered.concerts).toEqual([live]);
  const guestOnly = artistDiscography(artist, [guest], [], false);
  expect(guestOnly.editions).toEqual([guest]);
  expect(guestOnly.concerts).toEqual([]);
});
