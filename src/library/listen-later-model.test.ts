import { expect, it } from "vitest";
import { parseListenLater } from "./listen-later-model";
it("admits exact-source pending tracks and explicit partial artist selections", () => {
  const raw = {
    version: 1,
    items: [
      {
        reference: "track:/music/a.flac",
        title: "Example",
        release: "release:example",
        available: true,
        added_at: 1,
        completed_tracks: 0,
        track_count: 1,
        progress_limited: false,
      },
    ],
    artists: [{ reference: "artist:example", selected: false, partial: true }],
  };
  expect(parseListenLater(raw, "server").items[0]?.release).toBe("release:example");
  expect(() =>
    parseListenLater(
      { ...raw, items: [{ ...raw.items[0], release: "release:@phemios/local/other" }] },
      "server",
    ),
  ).toThrow();
  expect(() =>
    parseListenLater({ ...raw, items: [...raw.items, ...raw.items] }, "server"),
  ).toThrow();
  expect(() =>
    parseListenLater({ ...raw, items: [{ ...raw.items[0], reference: "artist:bad" }] }, "server"),
  ).toThrow();
  expect(() =>
    parseListenLater({ ...raw, items: [{ ...raw.items[0], completed_tracks: 2 }] }, "server"),
  ).toThrow();
  expect(() =>
    parseListenLater(
      { ...raw, artists: [{ reference: "artist:example", selected: true, partial: true }] },
      "server",
    ),
  ).toThrow();
});
