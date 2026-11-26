import { it, expect } from "vitest";
import { mtvPlaylist, youtubePlaylistUrl, parseMtvCatalog } from "./catalog";
it("derives available nonempty years and programme keys without accepting URLs or arbitrary paths", () => {
  const catalog = parseMtvCatalog(
    { "1981": ["abcdefghijk"], "2026": [], evil: ["bad"] },
    { "1stday": ["abcdefghijk"], raps: ["abcdefghijk"], "https://evil.example": [], empty: [] },
  );
  expect(catalog.years).toEqual([1981]);
  expect(catalog.channels.map((row) => row.value)).toEqual(["1stday", "raps"]);
  expect(mtvPlaylist(catalog, "raps")).toEqual(["abcdefghijk"]);
  expect(mtvPlaylist(catalog, "raps", 1981)).toEqual(["abcdefghijk"]);
  expect(mtvPlaylist(catalog, "unknown")).toEqual([]);
  expect(new URL(youtubePlaylistUrl(mtvPlaylist(catalog, "raps"))).hostname).toBe(
    "www.youtube-nocookie.com",
  );
  expect(() => youtubePlaylistUrl(["https://evil.example"])).toThrow();
  expect(() => parseMtvCatalog([], {})).toThrow();
});

it("restores a programme clip in the browser fallback at its recorded position", () => {
  const ids = ["M7lc1UVf-VE", "z5rRZdiu1UE"];
  const url = new URL(youtubePlaylistUrl(ids, { id: ids[1]!, position: 42.25 }));
  expect(url.pathname).toBe("/embed/z5rRZdiu1UE");
  expect(url.searchParams.get("start")).toBe("42");
  const foreign = new URL(youtubePlaylistUrl(ids, { id: "abcdefghijk", position: 42 }));
  expect(foreign.pathname).toBe("/embed/M7lc1UVf-VE");
  expect(foreign.searchParams.has("start")).toBe(false);
});
