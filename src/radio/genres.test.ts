import { expect, it } from "vitest";
import { radioGenres, radiosInGenre } from "./genres";
import { createRadioBrowseSession } from "./browse-session";
import type { Station } from "./directory";
const stations: Station[] = [
  {
    uuid: "one",
    name: "One",
    country: "FR",
    tags: " rock, metal, ROCK, ,",
    codec: "MP3",
    bitrate: 128,
  },
  { uuid: "two", name: "Two", country: "FR", tags: "Rock, jazz", codec: "MP3", bitrate: 128 },
  { uuid: "three", name: "Three", country: "FR", tags: "hard rock", codec: "MP3", bitrate: 128 },
  { uuid: "four", name: "Four", country: "FR", tags: "", codec: "MP3", bitrate: 128 },
];
it("counts each radio once per actual style and filters complete tags without substring matches", () => {
  expect(radioGenres(stations)).toEqual([
    { id: "hard rock", label: "Hard rock", count: 1 },
    { id: "jazz", label: "Jazz", count: 1 },
    { id: "metal", label: "Metal", count: 1 },
    { id: "rock", label: "Rock", count: 2 },
  ]);
  expect(radiosInGenre(stations, "rock").map((s) => s.uuid)).toEqual(["one", "two"]);
  expect(radiosInGenre(stations, undefined)).toBe(stations);
  expect(radiosInGenre(stations, "classical")).toEqual([]);
  expect(radioGenres([])).toEqual([]);
});
it("retains the genre and visible selection alongside the unfiltered directory page", () => {
  const session = createRadioBrowseSession();
  const criteria = { name: "", tag: "", country: "FR", secureOnly: true };
  session.remember(
    criteria,
    { criteria, stations, more: true, offset: 50, selected: 1, loaded: true, error: "" },
    "rock",
  );
  const retained = session.read()!;
  expect(retained.genre).toBe("rock");
  expect(
    radiosInGenre(retained.directory.stations, retained.genre)[retained.directory.selected]?.uuid,
  ).toBe("two");
  expect(retained.directory.stations).toHaveLength(4);
  retained.directory.stations[0]!.tags = "changed copy";
  expect(session.read()?.directory.stations[0]?.tags).toContain("metal");
});
