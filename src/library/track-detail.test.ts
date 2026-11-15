import { expect, it } from "vitest";
import {
  parseTrackDetail,
  trackMainArtists,
  trackCreditDescription,
  trackCreditLink,
  creditSourceLink,
} from "./track-detail";
const row = {
  reference: "track:solo",
  title: "Solo",
  release: null,
  disc_no: null,
  track_no: 1,
  size: 10,
  duration_ms: null,
  path: "/music/solo.flac",
  spectrum_available: false,
  analyses: [],
  properties: {
    codec: "flac",
    container: "flac",
    sample_rate: 48000,
    bit_depth: 24,
    channels: 2,
    bitrate_kbps: null,
    lossless: true,
  },
  tags: { mood: ["electric"] },
  credits: [{ reference: "artist:one", name: "One", role: "guitar", source: "tags" }],
};
it("preserves albumless metadata, tags and credited sources while refusing malformed facts", () => {
  expect(parseTrackDetail(row, row.reference).credits[0]?.source).toBe("tags");
  expect(parseTrackDetail(row, row.reference).release).toBeNull();
  expect(parseTrackDetail(row, row.reference).lyrics_available).toBeUndefined();
  expect(parseTrackDetail({ ...row, lyrics_available: true }, row.reference).lyrics_available).toBe(
    true,
  );
  expect(() => parseTrackDetail({ ...row, lyrics_available: "yes" }, row.reference)).toThrow();
  expect(() => parseTrackDetail({ ...row, size: -1 }, row.reference)).toThrow();
  expect(() =>
    parseTrackDetail({ ...row, properties: { ...row.properties, channels: "two" } }, row.reference),
  ).toThrow();
  expect(() =>
    parseTrackDetail(
      { ...row, credits: [{ ...row.credits[0], attributes: [{ name: false }] }] },
      row.reference,
    ),
  ).toThrow();
  expect(() =>
    parseTrackDetail({ ...row, credits: [{ ...row.credits[0], credited_as: 42 }] }, row.reference),
  ).toThrow();
  const instrument = {
    ...row.credits[0],
    attributes: [
      { id: "keyboard-id", name: "keyboard", value: null, credited_as: "electric piano" },
    ],
    credited_as: "Guest musician",
    began: "1991",
    ended: null,
    order: 2,
    source_id: null,
  };
  expect(parseTrackDetail({ ...row, credits: [instrument] }, row.reference).credits[0]).toEqual(
    instrument,
  );
  for (const invalid of [
    { attributes: null },
    { attributes: [null] },
    { attributes: [{ ...instrument.attributes[0], value: 7 }] },
    { order: -1 },
    { source_id: 42 },
  ]) {
    expect(() =>
      parseTrackDetail({ ...row, credits: [{ ...instrument, ...invalid }] }, row.reference),
    ).toThrow();
  }
  const dsd = {
    label: "DSD64",
    native_pcm: true,
    listening_rate: 88200,
    measurement_rate: 352800,
    reason: null,
  };
  const dsdRow = { ...row, properties: { ...row.properties, codec: "dsd", dsd } };
  expect(parseTrackDetail(dsdRow, row.reference).properties.dsd).toEqual(dsd);
  expect(() =>
    parseTrackDetail(
      { ...dsdRow, properties: { ...dsdRow.properties, dsd: { ...dsd, listening_rate: null } } },
      row.reference,
    ),
  ).toThrow();
  expect(() => parseTrackDetail({ ...row, tags: { mood: [false] } }, row.reference)).toThrow();
  expect(() => parseTrackDetail(row, "track:other")).toThrow();
});

it("displays attributed instruments and qualifiers without losing a legacy role", () => {
  const credit = { reference: "artist:one", name: "One", role: "instrument", source: "tags" };
  expect(trackCreditDescription(credit)).toBe("Instrument");
  expect(
    trackCreditDescription({
      ...credit,
      attributes: [
        { id: null, name: "keyboard", value: null, credited_as: null },
        { id: null, name: "guest", value: null, credited_as: "invité" },
        { id: null, name: "instrument", value: "electric piano", credited_as: null },
      ],
    }),
  ).toBe("Instrument · Claviers · guest (invité) · Instrument: electric piano");
});

it("preserves separate enriched credits and refuses malformed source identities and scopes", () => {
  const credit = {
    ...row.credits[0],
    reference: null,
    source: "musicbrainz",
    artist_mbid: "22222222-2222-4222-8222-222222222222",
    attributes: [],
    fetched_at: 42,
    work: null,
    role_id: null,
    relation_id: null,
  };
  expect(
    parseTrackDetail({ ...row, external_credits: [credit] }, row.reference).external_credits,
  ).toEqual([credit]);
  expect(parseTrackDetail(row, row.reference).external_credits).toBeUndefined();
  for (const invalid of [
    null,
    {},
    { ...credit, reference: "release:wrong" },
    { ...credit, artist_mbid: 7 },
    { ...credit, fetched_at: -1 },
    { ...credit, fetched_at: null },
    { ...credit, work: { mbid: "work" } },
    { ...credit, role_id: 7 },
    { ...credit, attributes: null },
  ]) {
    expect(() =>
      parseTrackDetail({ ...row, external_credits: [invalid] }, row.reference),
    ).toThrow();
  }
  expect(() => parseTrackDetail({ ...row, external_credits: null }, row.reference)).toThrow();
});

it("keeps the exact local artist route separate from the official source link", () => {
  expect(trackCreditLink({ reference: "artist:@phemios/local/player" })).toBe(
    "#/artist/artist%3A%40phemios%2Flocal%2Fplayer",
  );
  expect(trackCreditLink({ reference: null })).toBeUndefined();
  expect(creditSourceLink("artist", "22222222-2222-4222-8222-222222222222")).toBe(
    "https://musicbrainz.org/artist/22222222-2222-4222-8222-222222222222",
  );
  expect(creditSourceLink("artist", "../not-an-identity")).toBeUndefined();
});

it("preserves optional estimated tempo and refuses incoherent or invalid audio features", () => {
  const features = { profile: 1, tempo_bpm: 120, periodicity: 0.8 };
  expect(
    parseTrackDetail({ ...row, audio_features: features }, row.reference).audio_features,
  ).toEqual(features);
  expect(parseTrackDetail(row, row.reference).audio_features).toBeUndefined();
  expect(
    parseTrackDetail(
      { ...row, audio_features: { ...features, tempo_bpm: null, periodicity: null } },
      row.reference,
    ).audio_features?.tempo_bpm,
  ).toBeNull();
  for (const invalid of [
    null,
    {},
    { ...features, tempo_bpm: 221 },
    { ...features, tempo_bpm: NaN },
    { ...features, periodicity: -1 },
    { ...features, tempo_bpm: null },
    { ...features, profile: 0 },
  ]) {
    expect(() => parseTrackDetail({ ...row, audio_features: invalid }, row.reference)).toThrow();
  }
});

it("links the track's own principal artists on a compilation and uses the album artist only as a fallback", () => {
  const various = { reference: "artist:various", name: "Various Artists" };
  const original = row.credits[0]!;
  expect(
    trackMainArtists(
      [
        original,
        { ...original, role: "main", credited_as: " One & Co " },
        { ...original, role: "main" },
        { ...original, role: "main", reference: "artist:two", name: "Two" },
      ],
      various,
    ),
  ).toEqual([
    { reference: original.reference, name: "One & Co" },
    { reference: "artist:two", name: "Two" },
  ]);
  expect(trackMainArtists([original], various)).toEqual([various]);
  expect(trackMainArtists([original], undefined)).toEqual([]);
});

it("refuses an album link that belongs to another source", () => {
  const reference = "track:@phemios/local/solo";
  expect(() =>
    parseTrackDetail({ ...row, reference, release: "release:remote" }, reference),
  ).toThrow();
});
