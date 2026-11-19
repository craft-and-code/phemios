import { expect, it, vi } from "vitest";
import { findRecognizedAlbums, recognitionURL, type RecognizedTrack } from "./track-recognition";
import type { SearchOwner } from "./global-search";

const track: RecognizedTrack = {
  status: "match",
  title: 'The "Blue" Room',
  artist: "L'artiste",
  isrc: "GB-ABC-22-00001",
  appleMusic: null,
  artwork: null,
};
const owners: SearchOwner[] = ["local", "server"].map((source) => ({
  source: source as SearchOwner["source"],
  session: { nativeSession: source } as SearchOwner["session"],
}));

function engine(pages: Record<string, { title: string; detail: string; release: string }[]>) {
  return vi.fn(async (path, query, source) => {
    if (path === "/api/v1/status")
      return { capabilities: ["global_search_v1", "global_search_browse_v1", "music_search_v1"] };
    const rows = pages[source + "/" + query.kind];
    if (!rows) throw Error("offline");
    return {
      q: query.q,
      kind: query.kind,
      scanned_at: 1,
      catalog_revision: "1",
      groups: {
        [query.kind]: {
          offset: 0,
          limit: 50,
          total: rows.length,
          items: rows.map((item, index) => ({
            ...item,
            reference:
              (query.kind === "recordings" ? "recording:" : "track:") +
              "@phemios/" +
              source +
              "/" +
              index,
          })),
        },
      },
    };
  });
}

it("prefers an exact ISRC and falls back to exact title and artist in the other library", async () => {
  const recognized = {
    title: track.title,
    detail: "GBABC2200001",
    release: "release:@phemios/local/one",
  };
  const fallback = {
    title: track.title,
    detail: "Another edition",
    release: "release:@phemios/server/two",
  };
  const request = engine({
    "local/recordings": [recognized],
    "server/recordings": [{ ...fallback, detail: "GBABC2200002" }],
    "server/tracks": [fallback, fallback],
  });
  const result = await findRecognizedAlbums(track, owners, request, () => true);
  const requests = request.mock.calls.filter(([path]) => path !== "/api/v1/status");
  expect(requests.map(([, query]) => query.kind).sort()).toEqual([
    "recordings",
    "recordings",
    "tracks",
  ]);
  const fallbackQuery = requests.find(([, query]) => query.kind === "tracks")?.[1].q;
  expect(fallbackQuery).toBe(
    "aede:title:=" +
      '"The "\'"\'"Blue"\'"\'" Room"' +
      ' (mainartist:="L\'artiste" OR albumartist:="L\'artiste")',
  );
  expect(result.albums.map((album) => album.reference)).toEqual([
    recognized.release,
    fallback.release,
  ]);
  expect(result.incomplete).toBe(false);
});

it("marks a failed library lookup as incomplete and honors the active request", async () => {
  const request = engine({ "local/tracks": [] });
  const isolated = { ...track, isrc: null };
  expect(await findRecognizedAlbums(isolated, owners, request, () => true)).toEqual({
    albums: [],
    incomplete: true,
  });
  request.mockClear();
  expect((await findRecognizedAlbums(isolated, owners, request, () => false)).albums).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

it("opens only a secure URL on the intended Apple host", () => {
  const appleMusic = (host: string) => host === "music.apple.com";
  expect(recognitionURL("https://music.apple.com/fr/album/example/42", appleMusic)).toContain(
    "/42",
  );
  for (const url of [
    "http://music.apple.com/fr/album/42",
    "https://music.apple.com.example/42",
    "https://music.apple.com@other.example/42",
    "https://name@music.apple.com/42",
    "https://music.apple.com:1313/42",
  ])
    expect(recognitionURL(url, appleMusic)).toBeUndefined();
});
