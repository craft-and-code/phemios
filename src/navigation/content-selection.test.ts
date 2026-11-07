import { expect, it } from "vitest";
import { parseRoute } from "./routes";
import { suppressContentSelection } from "./content-selection";
it("keeps catalogue detail and nested collection content in the shared nonselectable surface", () => {
  for (const hash of [
    ...[
      "artists",
      "albums",
      "tracks",
      "boxsets",
      "compilations",
      "countries",
      "genres",
      "composers",
      "labels",
      "moods",
      "favourites",
      "rated",
      "tags",
      "collections",
      "history",
      "playlists",
      "radio",
      "podcasts",
      "streaming",
      "cd",
      "concerts",
      "players",
      "home",
      "relations",
    ].map((section) => `#/${section}`),
    "#/album/release%3Aexample",
    "#/track/track%3Aexample",
    "#/collections",
    "#/search?q=example",
    "#/podcasts",
    "#/radio",
    "#/players",
  ])
    expect(suppressContentSelection(parseRoute(hash)), hash).toBe(true);
});
it("preserves selection in readers, tools and outside the requested surfaces", () => {
  for (const hash of [
    "#/settings",
    "#/doctor",
    "#/analysis",
    "#/statistics",
    "#/encyclopedia",
    "#/folders",
    "#/unexpected",
  ])
    expect(suppressContentSelection(parseRoute(hash)), hash).toBe(false);
});
