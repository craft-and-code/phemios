import { expect, it, vi } from "vitest";
import { albumTracks, albumTrackDetails, discGroups, hasMultipleDiscs } from "./album-tracks";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const rows = Array.from({ length: 85 }, (_, i) => ({
  reference: `track:fictional-${i}`,
  title: `Theme ${(i % 22) + 1}`,
  disc_no: Math.floor(i / 22) + 1,
  track_no: (i % 22) + 1,
  album_position: i + 1,
  duration_ms: 123000,
  analysis_available: i === 0,
  spectrum_available: false,
  ...(i === 0 ? { lyrics_available: true, lyrics_synced: true } : {}),
}));
it("shows a disc label only when the album has distinct known CDs", () => {
  expect(hasMultipleDiscs([{ disc_no: 1 }, { disc_no: 1 }])).toBe(false);
  expect(hasMultipleDiscs([{ disc_no: null }, { disc_no: 1 }])).toBe(false);
  expect(hasMultipleDiscs([{ disc_no: 1 }, { disc_no: 2 }])).toBe(true);
  expect(hasMultipleDiscs([])).toBe(false);
});
it("loads a four-disc album from bounded pages, retaining duplicate titles and play indices", async () => {
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return { items: rows.slice(offset, offset + 50), total: 85, offset, scanned_at: 123 };
  });
  const tracks = await albumTracks("release:fictional");
  expect(requestAede).toHaveBeenCalledTimes(2);
  expect(tracks).toHaveLength(85);
  expect(tracks[0]?.lyrics_available).toBe(true);
  expect(tracks[0]?.lyrics_synced).toBe(true);
  expect(tracks[1]?.lyrics_synced).toBeUndefined();
  expect(tracks[1]?.lyrics_available).toBeUndefined();
  const groups = discGroups(tracks);
  expect(groups.map((g) => g.disc)).toEqual([1, 2, 3, 4]);
  expect(groups[1]?.tracks[0]?.index).toBe(22);
  expect(groups[1]?.tracks[0]?.track.track_no).toBe(1);
  expect(groups.flatMap((g) => g.tracks).map((r) => r.track.reference)).toEqual(
    rows.map((r) => r.reference),
  );
});
it("refuses incomplete or changed pages and explains an outdated disc contract", async () => {
  vi.mocked(requestAede).mockResolvedValue({
    items: [{ reference: "track:old", title: "Old" }],
    total: 1,
    offset: 0,
    scanned_at: 123,
  });
  await expect(albumTracks("release:fictional")).rejects.toThrow(/redémarr/i);
  vi.mocked(requestAede).mockResolvedValue({ items: [], total: 85, offset: 0, scanned_at: 123 });
  await expect(albumTracks("release:fictional")).rejects.toThrow(/page/i);
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return {
      items: rows.slice(offset, offset + 50),
      total: 85,
      offset,
      scanned_at: offset ? 124 : 123,
    };
  });
  await expect(albumTracks("release:fictional")).rejects.toThrow(/changé/i);
});

it("retires album pagination after its captured owner changes", async () => {
  const owner = {
    server: "https://music.example",
    account: { id: "one", username: "one", role: "user" as const },
  };
  let current = true;
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    current = false;
    return { items: rows.slice(offset, offset + 50), total: 85, offset, scanned_at: 123 };
  });
  expect(await albumTracks("release:fictional", { owner, current: () => current })).toEqual([]);
  expect(requestAede).toHaveBeenCalledTimes(1);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/v1/presentation/tracks",
    { ref: "release:fictional", offset: "0", limit: "50" },
    "GET",
    null,
    "server",
    owner,
  );
});

it("groups zero and absent disc ordinals together without changing queue positions", () => {
  const tracks = [null, 0, 1, 2].map((disc_no, index) => ({
    ...rows[index]!,
    disc_no,
    analyses: [],
  }));
  const groups = discGroups(tracks);
  expect(groups.map((group) => group.disc)).toEqual([null, 1, 2]);
  expect(groups[0]?.tracks.map((row) => row.index)).toEqual([0, 1]);
});

it("loads only exact credited placements without renumbering the album positions", async () => {
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["artist_track_pages"] }
      : {
          items: [rows[1], rows[30]].map((row) => ({ ...row, release: "release:fictional" })),
          total: 2,
          offset: 0,
          scanned_at: 123,
        },
  );
  const selected = await albumTracks("release:fictional", undefined, "artist:guest");
  expect(selected.map((row) => row.album_position)).toEqual([2, 31]);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/v1/presentation/tracks",
    { ref: "release:fictional", artist: "artist:guest", offset: "0", limit: "50" },
    "GET",
    null,
    "server",
    undefined,
  );
});
it("refuses unsupported artist filtering and cross-source artist identities before selecting tracks", async () => {
  vi.mocked(requestAede).mockClear().mockResolvedValue({ capabilities: [] });
  await expect(albumTracks("release:fictional", undefined, "artist:guest")).rejects.toThrow(
    /redémarr/i,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockClear();
  await expect(
    albumTracks("release:fictional", undefined, "artist:@phemios/local/guest"),
  ).rejects.toThrow();
  expect(requestAede).not.toHaveBeenCalled();
});

it("retains one engine storage projection across all album pages and refuses changed or malformed totals", async () => {
  const storage = {
    total_bytes: 85000,
    discs: [
      { disc: 1, bytes: 22000 },
      { disc: 2, bytes: 22000 },
    ],
  };
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return { items: rows.slice(offset, offset + 50), offset, total: 85, scanned_at: 123, storage };
  });
  expect((await albumTrackDetails("release:fictional")).storage).toEqual(storage);
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return {
      items: rows.slice(offset, offset + 50),
      offset,
      total: 85,
      scanned_at: 123,
      storage: { ...storage, total_bytes: offset ? 42 : 85000 },
    };
  });
  await expect(albumTrackDetails("release:fictional")).rejects.toThrow(/catalogue/);
  vi.mocked(requestAede).mockResolvedValue({ storage: { total_bytes: -1, discs: [] } });
  await expect(albumTrackDetails("release:fictional")).rejects.toThrow();
});

it("retains explicit current-analysis coverage without treating legacy availability as freshness", async () => {
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return {
      items: rows
        .slice(offset, offset + 50)
        .map((row) => ({ ...row, analysis_current: row.analysis_available })),
      total: 85,
      offset,
      scanned_at: 123,
    };
  });
  const tracks = await albumTracks("release:fictional");
  expect(tracks[0]?.analysis_current).toBe(true);
  expect(tracks[1]?.analysis_current).toBe(false);
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return { items: rows.slice(offset, offset + 50), total: 85, offset, scanned_at: 123 };
  });
  expect((await albumTracks("release:fictional"))[0]?.analysis_current).toBeUndefined();
});

it("retains physical source sizes across pages and refuses conflicting source metadata", async () => {
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return {
      items: rows
        .slice(offset, offset + 50)
        .map((row) => ({ ...row, source_file: { id: 1, bytes: 1000 } })),
      offset,
      total: 85,
      scanned_at: 123,
    };
  });
  expect((await albumTrackDetails("release:fictional")).tracks[84]?.source_file).toEqual({
    id: 1,
    bytes: 1000,
  });
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const offset = Number(query?.offset);
    return {
      items: rows
        .slice(offset, offset + 50)
        .map((row) => ({ ...row, source_file: { id: 1, bytes: offset ? 1001 : 1000 } })),
      offset,
      total: 85,
      scanned_at: 123,
    };
  });
  await expect(albumTrackDetails("release:fictional")).rejects.toThrow(/catalogue/);
});
