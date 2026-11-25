import { expect, it } from "vitest";
import { parseAlbum, parseArtist, parseSnapshot, sourceLink } from "./server";
const artist = {
  reference: "artist:1",
  name: "Écho",
  genre: "Rock",
  genres: ["Rock"],
  country: "GB",
  country_code: "GB",
  biography: "",
  release_refs: ["album:1"],
  search_fields: [],
  media: {},
  biography_credit: null,
};
const album = {
  reference: "album:1",
  artist: null,
  title: "Guests",
  year: 2002,
  compilation: true,
  tags: [],
  contributors: ["artist:1"],
  search_fields: [],
  track_count: 1,
};
it("preserves compilations, contributors and unknown origins without guessing", () => {
  const result = parseSnapshot({
    artists: [artist, { ...artist, reference: "artist:2", country: null, country_code: null }],
    albums: [album],
    server: "https://fictional.example",
    accountId: "test",
    scannedAt: 1,
  });
  expect(result.albums[0]?.artist).toBeNull();
  expect(result.artists[0]?.country).toBe("Royaume-Uni");
  expect(result.artists[1]?.country).toBeNull();
});
it("preserves the complete principal release count and accepts older artist rows", () => {
  expect(parseArtist(artist).principalReleaseCount).toBeUndefined();
  expect(parseArtist({ ...artist, principal_release_count: 0 }).principalReleaseCount).toBe(0);
  expect(parseArtist({ ...artist, principal_release_count: 4 }).principalReleaseCount).toBe(4);
  expect(() => parseArtist({ ...artist, principal_release_count: -1 })).toThrow();
});

it("retains a named principal album artist independently of the artist window", () => {
  expect(parseAlbum(album).artistName).toBeUndefined();
  expect(
    parseAlbum({ ...album, artist: "artist:band", artist_name: "Touring Band" }).artistName,
  ).toBe("Touring Band");
});

it("refuses duplicate identities and malformed years", () => {
  expect(() =>
    parseSnapshot({
      artists: [artist, artist],
      albums: [],
      server: "http://localhost",
      accountId: "test",
    }),
  ).toThrow();
  expect(() =>
    parseSnapshot({
      artists: [artist],
      albums: [{ ...album, year: 10000 }],
      server: "http://localhost",
      accountId: "test",
    }),
  ).toThrow();
});
it("attributed links cannot execute code", () => {
  expect(sourceLink("javascript:alert(1)")).toBeUndefined();
  expect(sourceLink("https://example.org/bio")).toBe("https://example.org/bio");
});

it("rejects malformed relationship provenance instead of drawing invented edges", () => {
  expect(() =>
    parseSnapshot({
      artists: [
        {
          ...artist,
          relations: [
            { reference: null, name: "Unknown", weight: -1, kind: "collaborated", source: "tags" },
          ],
        },
      ],
      albums: [],
      server: "http://localhost",
      accountId: "test",
      scannedAt: 1,
    }),
  ).toThrow();
});

it("retains optional catalog addition dates without guessing legacy dates", () => {
  const data = {
    artists: [artist],
    albums: [album],
    server: "http://localhost",
    accountId: "test",
    scannedAt: 1,
  };
  expect(parseSnapshot(data).albums[0]?.addedAt).toBeNull();
  expect(parseSnapshot({ ...data, albums: [{ ...album, added_at: 123 }] }).albums[0]?.addedAt).toBe(
    123,
  );
  expect(() => parseSnapshot({ ...data, albums: [{ ...album, added_at: -1 }] })).toThrow();
});

const publicSnapshot = () => ({
  artists: [],
  albums: [],
  server: "https://catalog.example",
  accountId: "fictional",
  scannedAt: 42,
});
const cachedTrack = {
  reference: "track:@phemios/server/first",
  title: "First track",
  release: null,
  album_title: null,
  disc_no: null,
  track_no: null,
  album_position: null,
  duration_ms: 1000,
  analysis_available: false,
  lyrics_available: true,
  spectrum_available: false,
};
const cachedLabel = {
  reference: "label:@phemios/server/imprint",
  name: "Fictional imprint",
  release_count: 1,
  releases: ["release:@phemios/server/first"],
  biography: {
    text: "Attributed label prose",
    url: "https://source.example/profile",
    lang: "en",
    licence: "CC BY-SA",
    source: "discogs",
  },
};
it("retains exact cached track and label facts without personal fields, while legacy arrays stay unknown", () => {
  const legacy = parseSnapshot(publicSnapshot());
  expect(legacy.tracks).toBeUndefined();
  expect(legacy.labels).toBeUndefined();
  const complete = parseSnapshot({
    ...publicSnapshot(),
    tracks: [{ ...cachedTrack, personal_note: "must not survive" }],
    labels: [cachedLabel],
  });
  expect(complete.tracks).toEqual([{ ...cachedTrack, analyses: [] }]);
  expect(complete.labels).toEqual([
    {
      reference: cachedLabel.reference,
      name: cachedLabel.name,
      releaseCount: 1,
      releases: cachedLabel.releases,
      biography: cachedLabel.biography,
    },
  ]);
});
it("refuses malformed optional projections and duplicate or cross-source identities", () => {
  for (const tracks of [
    null,
    {},
    [cachedTrack, cachedTrack],
    [{ ...cachedTrack, release: "release:@phemios/local/foreign" }],
  ])
    expect(() => parseSnapshot({ ...publicSnapshot(), tracks })).toThrow();
  for (const labels of [
    null,
    {},
    [cachedLabel, cachedLabel],
    [{ ...cachedLabel, releases: ["release:@phemios/local/foreign"] }],
  ])
    expect(() => parseSnapshot({ ...publicSnapshot(), labels })).toThrow();
});

it("retains an optional artist logo hint without inventing assets for older snapshots", () => {
  const fixture = {
    artists: [{ ...artist, media: { logo: true } }],
    albums: [],
    server: "http://localhost:8787",
    accountId: "fictional",
    scannedAt: 1,
  };
  expect(parseSnapshot(fixture).artists[0]?.media?.logo).toBe(true);
  expect(
    parseSnapshot({ ...fixture, artists: [{ ...artist, media: { logo: false } }] }).artists[0]
      ?.media?.logo,
  ).toBe(false);
  expect(
    parseSnapshot({ ...fixture, artists: [{ ...artist, media: {} }] }).artists[0]?.media?.logo,
  ).toBeUndefined();
});

it("retains composer identities while distinguishing an old projection from no credits", () => {
  const snapshot = { ...publicSnapshot(), albums: [album] };
  expect(parseSnapshot(snapshot).albums[0]?.composers).toBeUndefined();
  expect(
    parseSnapshot({ ...snapshot, albums: [{ ...album, composers: [] }] }).albums[0]?.composers,
  ).toEqual([]);
  expect(
    parseSnapshot({
      ...snapshot,
      albums: [{ ...album, composers: [{ reference: "artist:writer" }] }],
    }).albums[0]?.composers,
  ).toEqual(["artist:writer"]);
  expect(() => parseSnapshot({ ...snapshot, albums: [{ ...album, composers: [42] }] })).toThrow();
});

it("retains optional sourced album audio formats and refuses malformed summaries", () => {
  const album = {
    reference: "release:fixture",
    artist: null,
    title: "Horizons",
    year: 2026,
    compilation: false,
    tags: [],
    track_count: 1,
  };
  const fixture = { ...publicSnapshot(), albums: [album] };
  const formats = [{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }];
  expect(
    parseSnapshot({ ...fixture, albums: [{ ...album, audio_formats: formats }] }).albums[0]
      ?.audioFormats,
  ).toEqual(formats);
  expect(parseSnapshot(fixture).albums[0]?.audioFormats).toBeUndefined();
  for (const audio_formats of [
    null,
    {},
    [{ ...formats[0], sample_rate: -1 }],
    [{ ...formats[0], bit_depth: "24" }],
  ])
    expect(() => parseSnapshot({ ...fixture, albums: [{ ...album, audio_formats }] })).toThrow();
});

it("retains supplied disc counts and keeps a legacy edition unknown", () => {
  const snapshot = {
    artists: [artist],
    albums: [album],
    server: "https://fixture.example",
    accountId: "fixture",
    scannedAt: 1,
  };
  expect(parseSnapshot(snapshot).albums[0]?.discCount).toBeUndefined();
  for (const disc_count of [0, 1, 3])
    expect(
      parseSnapshot({ ...snapshot, albums: [{ ...album, disc_count }] }).albums[0]?.discCount,
    ).toBe(disc_count);
  for (const disc_count of [null, "2", -1, 1.5, true, Number.MAX_SAFE_INTEGER + 1])
    expect(() => parseSnapshot({ ...snapshot, albums: [{ ...album, disc_count }] })).toThrow();
});

it("retains an explicit publication category without guessing legacy album types", () => {
  const snapshot = {
    artists: [artist],
    albums: [album],
    server: "https://fixture.example",
    accountId: "fixture",
    scannedAt: 1,
  };
  expect(parseSnapshot(snapshot).albums[0]?.releaseCategory).toBeUndefined();
  expect(
    parseSnapshot({ ...snapshot, albums: [{ ...album, release_category: "ep" }] }).albums[0]
      ?.releaseCategory,
  ).toBe("ep");
  expect(
    parseSnapshot({ ...snapshot, albums: [{ ...album, release_category: "unknown" }] }).albums[0]
      ?.releaseCategory,
  ).toBe("unknown");
  for (const release_category of [null, 1, "", "unrecognized"])
    expect(() =>
      parseSnapshot({ ...snapshot, albums: [{ ...album, release_category }] }),
    ).toThrow();
});

it("retains an explicit inactive artist separately from an unknown or legacy activity", () => {
  const activity = {
    began: "1987",
    ended: "2018-06",
    homepage: "https://example.org/",
    active: false,
    kind: "Group",
    source: "musicbrainz",
    source_id: "11111111-1111-4111-8111-111111111111",
    fetched_at: 123,
  };
  const snapshot = parseSnapshot({
    artists: [
      { ...artist, activity },
      { ...artist, reference: "artist:unknown", activity: { ...activity, active: null } },
      { ...artist, reference: "artist:legacy" },
    ],
    albums: [],
    server: "https://example.org",
    accountId: "fictional",
    scannedAt: 1,
  });
  expect(snapshot.artists[0]?.activity).toMatchObject({
    active: false,
    began: "1987",
    ended: "2018-06",
    homepage: "https://example.org/",
  });
  expect(snapshot.artists[1]?.activity?.active).toBeNull();
  expect(snapshot.artists[2]?.activity).toBeUndefined();
});

it("identifies malformed album metadata fields without including private values", () => {
  for (const field of ["reference", "title", "artist"] as const) {
    expect(() => parseAlbum({ ...album, [field]: {} })).toThrow(`album.${field}`);
  }
});
