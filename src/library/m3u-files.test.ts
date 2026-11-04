import { expect, it } from "vitest";
import { m3uInventoryMessage, parseM3UDetail, parseM3UPage } from "./m3u-files";
const id = `m3u-file-${"a".repeat(64)}`;
const row = {
  id,
  name: "Artist collection",
  filename: "Artist collection.m3u8",
  path: "/music/artist/Artist collection.m3u8",
  track_count: null,
};
const page = { items: [row], total: 1, offset: 0, unavailable_roots: 0, unreadable_directories: 0 };
it("keeps unknown counts distinct and refuses wrong metadata or duplicated selectors", () => {
  expect(parseM3UPage(page, 0, "files").items[0]?.track_count).toBeNull();
  for (const patch of [
    { offset: 50 },
    { total: -1 },
    { unavailable_roots: -1 },
    { items: [row, row] },
    { items: [{ ...row, track_count: 0 }] },
    { items: [{ ...row, id: "playlist-a" }] },
  ])
    expect(() => parseM3UPage({ ...page, ...patch }, 0, "files")).toThrow();
});
it("keeps exact simple file text but validates its target and parsed count", () => {
  const file = { ...row, track_count: 2, content: "\uFEFFone.flac\r\n# ignored\r\ntwo.mp3\r\n" };
  expect(parseM3UDetail(file, id, "files")).toMatchObject({
    content: file.content,
    titles: ["one.flac", "two.mp3"],
  });
  for (const patch of [
    { id: `m3u-file-${"b".repeat(64)}` },
    { track_count: 3 },
    { content: "one\0.flac" },
  ])
    expect(() => parseM3UDetail({ ...file, ...patch }, id, "files")).toThrow();
});

it("retains only bounded exact source-owned artwork and does not invent it on older pages", () => {
  const art = {
    albums: ["release:one", "release:two", "release:three", "release:four"],
    album_count: 6,
  };
  const withArt = (artwork: unknown) => ({ ...page, items: [{ ...row, artwork }] });
  expect(parseM3UPage(withArt(art), 0, "files", "server").items[0]?.artwork).toEqual(art);
  expect(parseM3UPage(page, 0, "files").items[0]?.artwork).toBeUndefined();
  for (const artwork of [
    null,
    { albums: [], album_count: 0 },
    { albums: ["release:one"], album_count: 2 },
    { albums: ["release:one", "release:one"], album_count: 2 },
    { albums: ["track:one"], album_count: 1 },
    { albums: ["release:@phemios/local/one"], album_count: 1 },
  ])
    expect(() => parseM3UPage(withArt(artwork), 0, "files", "server")).toThrow();
});

it("names refused paths without showing zero counts or guessing older engines' paths", () => {
  const issue = { path: "/music/Locked", kind: "path_unreadable", reason: "permission_denied" };
  const data = parseM3UPage({ ...page, unreadable_directories: 1, issues: [issue] }, 0, "files");
  const message = m3uInventoryMessage(data);
  expect(message).toContain("/music/Locked — Accès refusé");
  expect(message).not.toContain("0 dossier");
  expect(
    m3uInventoryMessage(parseM3UPage({ ...page, unreadable_directories: 1 }, 0, "files")),
  ).toContain("ne fournit pas les chemins");
  expect(m3uInventoryMessage(parseM3UPage(page, 0, "files"))).toBe("");
  for (const issues of [
    [{ ...issue, kind: "other" }],
    [{ ...issue, path: "" }],
    Array.from({ length: 33 }, () => issue),
  ])
    expect(() => parseM3UPage({ ...page, issues }, 0, "files")).toThrow();
});
