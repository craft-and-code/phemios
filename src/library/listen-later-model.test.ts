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

it("honors engine insertion order and appends new same-second items on older engines", () => {
  const item = (title: string, added_at: number) => ({
    reference: `track:${title}`,
    title,
    available: true,
    added_at,
    completed_tracks: 0,
    track_count: 1,
    progress_limited: false,
  });
  const old = item("Old", 1);
  const selected = item("Selected", 2);
  const added = item("Added", 2);
  const raw = { version: 1, items: [selected, old], artists: [] };
  const initial = parseListenLater(raw, "server");
  expect(initial.items).toEqual([old, selected]);
  expect(
    parseListenLater({ ...raw, items: [added, selected, old] }, "server", initial.items).items,
  ).toEqual([old, selected, added]);
  const imported = item("Imported", 0);
  expect(
    parseListenLater(
      { ...raw, order: "insertion", items: [old, selected, added, imported] },
      "server",
    ).items,
  ).toEqual([old, selected, added, imported]);
});
