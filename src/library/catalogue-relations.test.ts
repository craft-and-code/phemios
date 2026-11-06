import { expect, it } from "vitest";
import { parseArtistRelations, parseTrackVersions } from "./catalogue-relations";

const track = "track:@phemios/local/one";
const row = {
  reference: "track:@phemios/local/live",
  title: "Signal en concert",
  album_title: "Scène",
  release: "release:@phemios/local/live",
  qualifiers: ["live"],
};
const versions = { same_recording: { items: [], total: 0 }, same_work: { items: [row], total: 1 } };

it("accepts distinct local versions and refuses cross-library, repeated or self links", () => {
  expect(parseTrackVersions(versions, track)).toEqual(versions);
  expect(parseTrackVersions(undefined, track)).toBeUndefined();
  for (const broken of [
    { items: [{ ...row, release: "release:remote" }], total: 1 },
    { items: [{ ...row, reference: track }], total: 1 },
    { items: [row, row], total: 2 },
    { items: [row], total: 99 },
  ])
    expect(() => parseTrackVersions({ ...versions, same_work: broken }, track)).toThrow();
});

it("preserves a return to the same band as a separate period", () => {
  const artist = "artist:@phemios/local/band";
  const member = {
    reference: "artist:@phemios/local/musician",
    artist_mbid: "22222222-2222-4222-8222-222222222222",
    name: "Camille Laurent",
    credited_as: null,
    side: "member",
    role: "member of band",
    attributes: ["guitar"],
    began: "1980",
    ended: "1983",
    over: true,
    source: "musicbrainz",
  };
  const memberships = {
    items: [member, { ...member, began: "1997", ended: null, over: false }],
    total: 2,
  };
  expect(parseArtistRelations({ reference: artist, memberships }, artist)).toEqual({ memberships });
  expect(parseArtistRelations({ reference: artist }, artist)).toEqual({});
  expect(() => parseArtistRelations({ reference: artist, memberships }, "artist:other")).toThrow();
});

it("accepts a sourced member profile and refuses a contributor from another library", () => {
  const reference = "artist:@phemios/local/band";
  const contributor = {
    reference: "artist:@phemios/local/mbid:22222222-2222-4222-8222-222222222222",
  };
  const member = {
    reference: null,
    contributor,
    artist_mbid: "22222222-2222-4222-8222-222222222222",
    name: "Camille Laurent",
    side: "member",
    role: "member of band",
    source: "musicbrainz",
    credited_as: null,
    attributes: [],
    began: null,
    ended: null,
    over: null,
  };
  const detail = { reference, memberships: { items: [member], total: 1 } };
  expect(parseArtistRelations(detail, reference).memberships?.items).toEqual([member]);
  member.contributor = { reference: "artist:mbid:22222222-2222-4222-8222-222222222222" };
  expect(() => parseArtistRelations(detail, reference)).toThrow();
});
