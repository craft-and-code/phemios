import { expect, it, vi } from "vitest";
import { readArtistReport } from "./artist-report-read";
import { reportFixture } from "./artist-report.test-fixtures";
import type { Snapshot } from "./server";
const snapshot: Snapshot = {
  artists: [],
  albums: [],
  server: "https://music.example",
  accountId: "listener",
  scannedAt: 42,
  catalogueOnDemand: { artists: 1, albums: 100, labels: 0, tracks: 100, revision: "7" },
};
const capabilities = [
  "artist_discography_categories_v1",
  "artist_discography_edition_layout_v1",
  "missing_studio_albums",
  "music_relations_v1",
  "artist_full_relations_v1",
];
function fixture() {
  const album = (index: number) => ({
    reference: `release:owned-${index}`,
    artist: reportFixture.artist.reference,
    title: `Album ${index}`,
    year: 2000 + index,
    tags: [],
    compilation: false,
    release_category: "album",
  });
  const rows = Array.from({ length: 51 }, (_, index) => album(index));
  const request = vi.fn(async (path: string, query: Record<string, string>): Promise<unknown> => {
    if (path.endsWith("status")) return { capabilities };
    if (path === "/api/v1/artist")
      return {
        reference: reportFixture.artist.reference,
        relations_complete: true,
        memberships: { items: [], total: 0 },
        credit_contributions: {
          tracks: { items: [], total: 0 },
          editions: { items: [], total: 0 },
        },
      };
    if (path.endsWith("annotation"))
      return { reference: reportFixture.artist.reference, annotation: reportFixture.annotation };
    if (path.endsWith("missing"))
      return { scanned_at: 42, offset: 0, limit: 200, items: reportFixture.missing, total: 1 };
    const offset = Number(query.offset);
    return {
      scanned_at: 42,
      catalog_revision: "7",
      offset,
      limit: 50,
      total: 51,
      principal: true,
      categories: { album: 51 },
      items: rows.slice(offset, offset + 50),
      contributions: { offset, total: 0, items: [] },
    };
  });
  return { request, rows };
}
it("exports all edition pages and hidden missing claims independently of visible filters", async () => {
  const { request } = fixture();
  const report = await readArtistReport(reportFixture.artist, snapshot, request, () => true);
  expect(report.albums).toHaveLength(51);
  expect(report.albums.at(-1)?.title).toBe("Album 50");
  expect(report.missing[0]?.set_aside).toBe(true);
  expect(report.annotation?.note).toContain("dynamique naturelle");
  const queries = request.mock.calls
    .filter(([path]) => path.endsWith("presentation/albums"))
    .map(([, query]) => query);
  expect(queries.map((query) => query.offset)).toEqual(["0", "50", "0"]);
  expect(
    queries.every((query) => query.separate_editions === "true" && !query.release_category),
  ).toBe(true);
});
it("retires collection immediately after the captured account changes", async () => {
  const { request } = fixture();
  let current = true;
  const read = vi.fn(async (path: string, query: Record<string, string>) => {
    const row = await request(path, query);
    if (query.offset === "50") current = false;
    return row;
  });
  await expect(
    readArtistReport(reportFixture.artist, snapshot, read, () => current),
  ).rejects.toThrow("compte");
  expect(read.mock.calls.some(([path]) => path.endsWith("annotation"))).toBe(false);
});
it("refuses a changed catalogue revision rather than publishing mixed pages", async () => {
  const { request } = fixture();
  const read = async (path: string, query: Record<string, string>) => {
    const row = await request(path, query);
    return query.offset === "50" ? { ...(row as object), catalog_revision: "8" } : row;
  };
  await expect(readArtistReport(reportFixture.artist, snapshot, read, () => true)).rejects.toThrow(
    "catalogue",
  );
});
it("does not treat a legacy credit preview as a complete artist report", async () => {
  const { request } = fixture();
  const read = async (path: string, query: Record<string, string>) =>
    path.endsWith("status")
      ? { capabilities: capabilities.filter((cap) => cap !== "artist_full_relations_v1") }
      : path === "/api/v1/artist"
        ? {
            reference: reportFixture.artist.reference,
            memberships: { items: [], total: 0 },
            credit_contributions: {
              tracks: {
                items: Array.from({ length: 100 }, (_, index) => ({
                  reference: `track:${index}`,
                  title: `Track ${index}`,
                  release: null,
                  album_title: null,
                  roles: [],
                })),
                total: 101,
              },
              editions: { items: [], total: 0 },
            },
          }
        : request(path, query);
  await expect(readArtistReport(reportFixture.artist, snapshot, read, () => true)).rejects.toThrow(
    "Mettez à jour",
  );
});
it("rejects duplicate missing claims rather than silently merging them", async () => {
  const { request } = fixture();
  const read = async (path: string, query: Record<string, string>) =>
    path.endsWith("missing")
      ? {
          scanned_at: 42,
          offset: 0,
          limit: 200,
          total: 2,
          items: [...reportFixture.missing, ...reportFixture.missing],
        }
      : request(path, query);
  await expect(readArtistReport(reportFixture.artist, snapshot, read, () => true)).rejects.toThrow(
    "Pagination",
  );
});

it("refuses missing relation projections even when a server claims full export support", async () => {
  const { request } = fixture();
  const read = async (path: string, query: Record<string, string>) =>
    path === "/api/v1/artist"
      ? { reference: reportFixture.artist.reference, relations_complete: true }
      : request(path, query);
  await expect(readArtistReport(reportFixture.artist, snapshot, read, () => true)).rejects.toThrow(
    "Relations musicales",
  );
});
