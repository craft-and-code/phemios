import { afterEach, expect, it } from "vitest";
import { fixture, original, owner, reference } from "./test-fixtures";
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((end) => end()));
async function cachedFixture() {
  const f = fixture(true);
  cleanup.push(f.dispose);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        cached: true,
        snapshot: {
          ...original,
          revision: null,
          format: "Catalogue",
          fields: {
            title: ["Cached title"],
            album: ["Cached album"],
            track: ["1/2"],
            disc: ["1/1"],
          },
          available: [],
        },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.add([reference]);
  return f;
}
it("shows catalogue fields without a writable revision and verifies true originals before review", async () => {
  const f = await cachedFixture();
  expect(f.request.mock.calls[0]![1]).toEqual({ references: [reference], cached: true });
  expect(f.editor.rows()[0]!.snapshot.revision).toBeNull();
  f.editor.change(reference, "album", ["Reviewed album"]);
  let finish!: (value: unknown) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const checking = f.editor.beginReview();
  expect(f.editor.busy()).toBe(true);
  expect(() => f.editor.stage([{ reference, field: "title", values: ["Late"] }])).toThrow();
  expect(f.editor.review()).toBeUndefined();
  finish({
    items: [{ reference: "track:one", file_name: "one.flac", snapshot: original }],
    errors: [],
    requires_approval: false,
  });
  await checking;
  expect(f.request.mock.calls[1]![1]).toEqual({ references: [reference] });
  expect(f.editor.rows()[0]!.snapshot.fields.album).toEqual(original.fields.album);
  expect(f.editor.rows()[0]!.draft.title).toEqual(original.fields.title);
  expect(f.editor.rows()[0]!.draft.album).toEqual(["Reviewed album"]);
  expect(f.editor.rows()[0]!.draft["extra:ISRC"]).toEqual(original.fields["extra:ISRC"]);
  expect(f.editor.review()).toEqual([
    { reference, revision: original.revision, fields: { album: ["Reviewed album"] } },
  ]);
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
});
it("keeps drafts and refuses review when the file cannot be verified", async () => {
  const f = await cachedFixture();
  f.editor.change(reference, "title", ["Desired title"]);
  f.request.mockResolvedValueOnce({
    items: [],
    errors: [{ reference: "track:one", message: "File unavailable" }],
    requires_approval: false,
  });
  await expect(f.editor.beginReview()).rejects.toThrow(/unavailable/);
  expect(f.editor.review()).toBeUndefined();
  expect(f.editor.rows()[0]!.draft.title).toEqual(["Desired title"]);
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
});
it("retires a verification response after account replacement", async () => {
  const f = await cachedFixture();
  f.editor.change(reference, "title", ["Desired title"]);
  let finish!: (value: unknown) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const checking = f.editor.beginReview();
  f.setAccount({ ...owner, nativeSession: "replacement" });
  finish({
    items: [{ reference: "track:one", file_name: "one.flac", snapshot: original }],
    errors: [],
    requires_approval: false,
  });
  await checking;
  expect(f.editor.rows()).toEqual([]);
  expect(f.editor.review()).toBeUndefined();
});

it("keeps cache-equal assignments and empty clears pending until the real file has been compared", async () => {
  const f = await cachedFixture();
  f.editor.batch("album", ["Cached album"]);
  f.editor.batch("comment", []);
  expect(f.editor.pending()).toEqual([
    { reference, revision: null, fields: { album: ["Cached album"], comment: [] } },
  ]);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        snapshot: {
          ...original,
          fields: { ...original.fields, comment: ["Actual comment absent from cache"] },
        },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.beginReview();
  expect(f.editor.rows()[0]!.snapshot.fields.comment).toEqual(["Actual comment absent from cache"]);
  expect(f.editor.review()).toEqual([
    { reference, revision: original.revision, fields: { album: ["Cached album"], comment: [] } },
  ]);
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
});
it("individual restoration and discard cancel explicit cache intent without reading files", async () => {
  const f = await cachedFixture();
  f.editor.change(reference, "album", ["Cached album"]);
  expect(f.editor.pending()).toHaveLength(1);
  f.editor.restore(reference, "album");
  expect(f.editor.pending()).toEqual([]);
  f.editor.change(reference, "title", ["Cached title"]);
  expect(f.editor.pending()).toHaveLength(1);
  f.editor.discard();
  expect(f.editor.pending()).toEqual([]);
  await f.editor.beginReview();
  expect(f.request).toHaveBeenCalledTimes(1);
});
it("retains provider proposals equal to the cache until the actual tags are read", async () => {
  const f = await cachedFixture();
  f.request.mockResolvedValueOnce({
    source: "https://musicbrainz.org/release/00000000-0000-4000-8000-000000000001",
    items: [{ track: 1, disc: 1, fields: { title: ["Cached title"] } }],
  });
  await f.editor.musicbrainz("00000000-0000-4000-8000-000000000001");
  expect(f.editor.pending()[0]?.fields).toEqual({ title: ["Cached title"] });
  await f.editor.beginReview();
  expect(f.editor.review()?.[0]?.fields).toEqual({ title: ["Cached title"] });
});
it("rejects a response marked as cached during mandatory file verification even with a hash", async () => {
  const f = await cachedFixture();
  f.editor.change(reference, "album", ["Proposed"]);
  f.request.mockResolvedValueOnce({
    items: [{ reference: "track:one", file_name: "one.flac", cached: true, snapshot: original }],
    errors: [],
    requires_approval: false,
  });
  await expect(f.editor.beginReview()).rejects.toThrow(/invalide/);
  expect(f.editor.review()).toBeUndefined();
  expect(f.editor.rows()[0]!.snapshot.revision).toBeNull();
  expect(f.editor.rows()[0]!.draft.album).toEqual(["Proposed"]);
});

it("retires explicit cached assignments that already match the actual file without writing", async () => {
  const f = await cachedFixture();
  f.editor.change(reference, "title", ["Cached title"]);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        snapshot: {
          ...original,
          fields: { ...original.fields, title: ["Cached title"] },
        },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.beginReview();
  expect(f.request).toHaveBeenCalledTimes(2);
  expect(f.editor.rows()[0]!.snapshot.revision).toBe(original.revision);
  expect(f.editor.pending()).toEqual([]);
  expect(f.editor.review()).toBeUndefined();
});
