import { expect, it } from "vitest";
import { csvDocument, statisticsCsv } from "./statistics-csv";
import { statisticsReader } from "./statistics";
it("quotes labels and preserves Unicode while neutralizing spreadsheet formulas", () => {
  const csv = csvDocument([
    ["group", 'A;B"C\nD', 12, "bytes"],
    ["group", "=1+1", 0, ""],
  ]);
  expect(csv.startsWith("\ufeff")).toBe(true);
  expect(csv).toContain('"A;B""C\nD"');
  expect(csv).toContain('"\'=1+1"');
});
it("exports all paged categories and refuses a changed epoch or replaced account", async () => {
  const group = (items: unknown[], offset: number) => ({
    items: items.slice(offset, offset + 50),
    total: items.length,
    offset,
    limit: 50,
    scanned_at: 1,
  });
  const codecs = [
    { label: "FLAC", count: 2, bytes: 100 },
    ...Array.from({ length: 49 }, (_, index) => ({ label: `Codec ${index}`, count: 1, bytes: 50 })),
    { label: "WAV", count: 1, bytes: 50 },
  ];
  const payload = (offset: number) => ({
    scanned_at: 1,
    catalog_revision: "7",
    albums: 2,
    compilations: 1,
    artists: 5,
    album_artists: 2,
    labels: 1,
    genres: 2,
    files: 51,
    tracks: 51,
    duration_ms: 123456,
    bytes: 3456789,
    tracks_without_album: 0,
    completeness: { covers: 0.5, years: 1, genres: 1, mbid: 0 },
    by_codec: group(codecs, offset),
    by_quality: group([{ label: "Lossless (CD)", count: 51, bytes: 3456789 }], offset),
    by_sample_rate: group([], offset),
    by_decade: group([], offset),
    by_country: group([], offset),
    roles: group([], offset),
    top: { artists: group([], offset), writers: group([], offset) },
  });
  const read = statisticsReader(async (offset) => payload(offset));
  const csv = await statisticsCsv(read, [["cache", "local coverage", 3, "count"]]);
  expect(csv).toContain('"WAV";"50";"bytes"');
  expect(csv.match(/"Lossless \(CD\)"[^\r]+/g)).toHaveLength(2);
  expect(csv).toContain('"Durée totale";"123456";"ms"');
  expect(csv).toContain('"Espace occupé";"3456789";"bytes"');
  expect(csv).toContain('"Albums avec pochette";"0.5";"ratio"');
  expect(csv).toContain('"cache";"local coverage";"3";"count"');
  expect(csv.indexOf('"WAV"')).toBeLessThan(csv.indexOf('"Lossless (CD)"'));
  await expect(
    statisticsCsv(
      async (offset) => ({ ...(await read(offset)), catalog_revision: offset ? "8" : "7" }),
      [],
    ),
  ).rejects.toThrow(/catalogue/);
  await expect(
    statisticsCsv(async (offset) => ({ ...(await read(offset)), scanned_at: offset ? 2 : 1 }), []),
  ).rejects.toThrow(/catalogue/);
  await expect(statisticsCsv(read, [], () => false)).rejects.toThrow();
});
