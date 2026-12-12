import { afterEach, expect, it } from "vitest";
import { fixture, original, owner, reference } from "./test-fixtures";
import { changes } from "./model";
const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
});
function setup() {
  const f = fixture();
  cleanups.push(f.dispose);
  return f;
}
it("keeps edits separate, restores individual values and never writes during preparation", async () => {
  const f = setup();
  await f.editor.add([reference]);
  f.editor.change(reference, "album", ["New album"]);
  expect(f.editor.rows()[0]!.snapshot.fields.album).toEqual(original.fields.album);
  expect(f.editor.pending()[0]!.fields).toEqual({ album: ["New album"] });
  f.editor.restore(reference, "album");
  expect(f.editor.pending()).toEqual([]);
  expect(f.request).toHaveBeenCalledTimes(1);
});
it("requires a captured review before disk publication and locks MCP edits during it", async () => {
  const f = setup();
  await f.editor.add([reference]);
  f.editor.change(reference, "title", ["Reviewed"]);
  await f.editor.confirm("");
  expect(f.request).toHaveBeenCalledTimes(1);
  await f.editor.beginReview();
  expect(() => f.editor.stage([{ reference, field: "title", values: ["Late"] }])).toThrow(
    /validation/,
  );
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        snapshot: {
          ...original,
          revision: "b".repeat(64),
          fields: { ...original.fields, title: ["Reviewed"] },
        },
      },
    ],
    rescan_required: true,
  });
  await f.editor.confirm("");
  expect(f.request.mock.calls.find(([path]) => path.endsWith("/write"))![1]).toMatchObject({
    confirmed: true,
    changes: [{ reference, revision: original.revision, fields: { title: ["Reviewed"] } }],
  });
  expect(f.editor.pending()).toEqual([]);
  expect(f.rescan).toHaveBeenCalledOnce();
  expect(f.editor.review()).toBeUndefined();
});
it("requires the original administrator’s password per review for secondary admins", async () => {
  const f = setup();
  f.setAccount({ ...owner, account: { ...owner.account, id: "secondary" } });
  await f.editor.add([reference]);
  f.editor.change(reference, "title", ["Reviewed"]);
  await f.editor.beginReview();
  expect(f.editor.approval()).toBe(true);
  await f.editor.confirm("");
  expect(f.editor.review()).toBeDefined();
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        snapshot: {
          ...original,
          revision: "b".repeat(64),
          fields: { ...original.fields, title: ["Reviewed"] },
        },
      },
    ],
  });
  await f.editor.confirm("fixture-password");
  const write = f.request.mock.lastCall;
  expect(write?.[0]).toBe("/api/admin/v1/file-tags/write");
  expect(write?.[1]).toMatchObject({ approval_password: "fixture-password" });
  f.editor.change(reference, "title", ["Second review"]);
  await f.editor.beginReview();
  await f.editor.confirm("");
  expect(f.request.mock.calls.filter(([path]) => path.endsWith("/write"))).toHaveLength(1);
});
it("rejects non-admins and cross-library selection", async () => {
  const f = setup();
  await expect(f.editor.add(["track:@phemios/server/foreign"])).rejects.toThrow(/bibliothèque/);
  f.setAccount({ ...owner, account: { ...owner.account, role: "user" } });
  await expect(f.editor.add([reference])).rejects.toThrow(/administrateur/);
  expect(f.request).not.toHaveBeenCalled();
});
it("discards stale reads on account replacement", async () => {
  const f = setup();
  let finish!: (value: unknown) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.editor.add([reference]);
  f.setAccount({ ...owner, nativeSession: "other" });
  finish({
    items: [{ reference: "track:one", file_name: "one.flac", snapshot: original }],
    errors: [],
    requires_approval: false,
  });
  await pending;
  expect(f.editor.rows()).toEqual([]);
  expect(f.editor.selected()).toEqual([]);
});
it("selection inversion, reordering and numbering use only the selected rows in visible order", async () => {
  const f = setup();
  f.request.mockResolvedValueOnce({
    items: ["one", "two", "three"].map((name, i) => ({
      reference: `track:${name}`,
      file_name: `${name}.flac`,
      snapshot: { ...original, fields: { ...original.fields, track: [`${i + 1}/3`] } },
    })),
    errors: [],
    requires_approval: false,
  });
  await f.editor.add([reference, "track:@phemios/local/two", "track:@phemios/local/three"]);
  f.editor.move("track:@phemios/local/three", reference);
  f.editor.select("none");
  f.editor.toggle(reference);
  f.editor.select("invert");
  f.editor.number();
  expect(f.editor.rows().map((row) => row.draft.track)).toEqual([["1/2"], ["1/3"], ["2/2"]]);
  expect(Object.keys(changes(f.editor.rows()[1]!))).toEqual([]);
});
it("rejects unknown fields atomically and retains unrelated tags for batch edits", async () => {
  const f = setup();
  await f.editor.add([reference]);
  expect(() =>
    f.editor.stage([
      { reference, field: "title", values: ["New"] },
      { reference, field: "path", values: ["elsewhere"] },
    ]),
  ).toThrow();
  expect(f.editor.pending()).toEqual([]);
  f.editor.batch("genre", ["Rock", "Metal"]);
  expect(f.editor.rows()[0]!.draft["extra:ISRC"]).toEqual(original.fields["extra:ISRC"]);
});
it("cancelled review and discarded drafts never send a write", async () => {
  const f = setup();
  await f.editor.add([reference]);
  f.editor.change(reference, "title", ["New"]);
  await f.editor.beginReview();
  f.editor.cancelReview();
  f.editor.discard();
  expect(f.editor.pending()).toEqual([]);
  expect(f.request).toHaveBeenCalledTimes(2);
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
});

it("reports invalid UI text without losing the draft or throwing from the input event", async () => {
  const f = setup();
  await f.editor.add([reference]);
  expect(f.editor.change(reference, "title", ["x".repeat(16385)])).toBe(false);
  expect(f.editor.error()).not.toBe("");
  expect(f.editor.pending()).toEqual([]);
});

it("keeps the local library qualifier until the native bridge and accepts its qualified reply", async () => {
  const f = setup();
  f.request.mockImplementationOnce(async (_path, body) => {
    expect(body).toEqual({ references: [reference] });
    return {
      items: [
        {
          reference,
          cover_reference: "release:@phemios/local/album",
          file_name: "one.flac",
          snapshot: original,
        },
      ],
      errors: [],
      requires_approval: false,
    };
  });
  await f.editor.add([reference]);
  expect(f.editor.rows()[0]!.reference).toBe(reference);
  expect(f.editor.rows()[0]!.cover_reference).toBe("release:@phemios/local/album");
  f.editor.change(reference, "title", ["Reviewed"]);
  await f.editor.beginReview();
  f.request.mockResolvedValueOnce({
    items: [
      { reference, snapshot: { ...original, fields: { ...original.fields, title: ["Reviewed"] } } },
    ],
  });
  await f.editor.confirm("");
  expect(f.request.mock.calls.find(([path]) => path.endsWith("/write"))![1]).toMatchObject({
    changes: [{ reference }],
  });
  expect(f.editor.pending()).toEqual([]);
});

it("keeps unsupported videos visible while batch edits, numbering and provider proposals affect only editable files", async () => {
  const f = setup(),
    video = "video:@phemios/local/release:album#1111111111111111";
  f.request.mockResolvedValueOnce({
    items: [
      { reference: "track:one", file_name: "one.flac", snapshot: original },
      {
        reference: video,
        file_name: "bonus.webm",
        read_only: "Unsupported video",
        snapshot: { ...original, format: "Video", fields: {} },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.add([reference, video]);
  expect(f.editor.rows()).toHaveLength(2);
  f.editor.batch("album", ["Reviewed album"]);
  f.editor.number();
  expect(f.editor.pending()).toHaveLength(1);
  expect(f.editor.rows()[1]!.draft).toEqual({});
  expect(() =>
    f.editor.stage([{ reference: video, field: "title", values: ["Changed"] }]),
  ).toThrow();
  f.request.mockResolvedValueOnce({
    source: "https://musicbrainz.org/release/00000000-0000-4000-8000-000000000001",
    items: [{ track: 1, disc: 1, fields: { title: ["Provider title"] } }],
  });
  await f.editor.musicbrainz("00000000-0000-4000-8000-000000000001");
  expect(f.editor.rows()[0]!.draft.title).toEqual(["Provider title"]);
  expect(f.editor.rows()[1]!.draft).toEqual({});
});
