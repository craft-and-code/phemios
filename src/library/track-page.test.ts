import { it, expect } from "vitest";
import { parseTrackPage } from "./track-page";
it("preserves albumless tracks, distinct placements and exact page windows", () => {
  const row = {
    reference: "track:one",
    title: "Theme",
    release: null,
    album_title: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    duration_ms: 1000,
    analysis_available: false,
    spectrum_available: false,
  };
  const page = { items: [row], total: 1, offset: 0, limit: 50, scanned_at: 10 };
  expect(parseTrackPage(page, 0).items[0]?.release).toBeNull();
  expect(parseTrackPage(page, 0).items[0]?.lyrics_available).toBeUndefined();
  expect(
    parseTrackPage({ ...page, items: [{ ...row, lyrics_available: true }] }, 0).items[0]
      ?.lyrics_available,
  ).toBe(true);
  expect(() =>
    parseTrackPage({ ...page, items: [{ ...row, lyrics_available: "yes" }] }, 0),
  ).toThrow();
  expect(() => parseTrackPage({ ...page, offset: 1 }, 0)).toThrow();
  expect(() => parseTrackPage({ ...page, items: [row, row], total: 2 }, 0)).toThrow();
  expect(() => parseTrackPage({ ...page, items: [{ ...row, duration_ms: -1 }] }, 0)).toThrow();
});

it("rejects duplicate, out-of-domain or fractional track histogram bins", () => {
  const page = { items: [], total: 0, offset: 0, limit: 50, scanned_at: 10 };
  expect(parseTrackPage({ ...page, histogram: { years: [], alphabet: [] } }, 0).histogram).toEqual({
    years: [],
    alphabet: [],
  });
  for (const alphabet of [
    [{ value: 28, count: 1 }],
    [
      { value: 1, count: 1 },
      { value: 1, count: 2 },
    ],
    [{ value: 2, count: 0.5 }],
  ])
    expect(() => parseTrackPage({ ...page, histogram: { years: [], alphabet } }, 0)).toThrow();
});

it("preserves an optional private search result revision and rejects malformed stamps", () => {
  const page = { items: [], total: 0, offset: 0, limit: 50, scanned_at: 10 };
  expect(parseTrackPage(page, 0).resultRevision).toBeUndefined();
  const resultRevision = "f9ec4d19d81a2b07";
  expect(parseTrackPage({ ...page, result_revision: resultRevision }, 0).resultRevision).toBe(
    resultRevision,
  );
  expect(() => parseTrackPage({ ...page, result_revision: null }, 0)).toThrow();
});
