import { createRoot } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { createTagTable } from "./table-state";
import { fixture, original, reference } from "./test-fixtures";
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((end) => end()));
async function tableFixture() {
  const f = fixture();
  cleanup.push(f.dispose);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        snapshot: { ...original, fields: { ...original.fields, title: ["Title 10"] } },
      },
      {
        reference: "track:two",
        file_name: "two.flac",
        snapshot: { ...original, fields: { ...original.fields, title: ["Title 2"] } },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.add([reference, "track:@phemios/local/two"]);
  const table = createRoot((end) => {
    cleanup.push(end);
    return createTagTable(f.editor);
  });
  return { ...f, table };
}
it("sorts naturally in both directions, restores manual order and numbers the visible selection", async () => {
  const f = await tableFixture();
  f.table.sortBy("title");
  expect(f.table.rows().map((row) => row.file_name)).toEqual(["two.flac", "one.flac"]);
  f.editor.number(
    1,
    f.table.rows().map((row) => row.reference),
  );
  expect(f.editor.rows().map((row) => row.draft.track)).toEqual([["2/2"], ["1/2"]]);
  f.table.sortBy("title");
  expect(f.table.rows()[0]!.file_name).toBe("one.flac");
  f.table.sortBy("title");
  expect(f.table.sort()).toBeUndefined();
  f.table.sortBy("title");
  f.table.moveRow(reference, "track:@phemios/local/two");
  expect(f.table.sort()).toBeUndefined();
  expect(f.editor.rows()[0]!.reference).toBe(reference);
});
it("retains distinct column identities and range selection without selecting through an editor", async () => {
  const f = await tableFixture();
  f.table.moveColumn("album", "artist");
  expect(
    f.table
      .columns()
      .slice(0, 4)
      .map(([field]) => field),
  ).toEqual(["track", "title", "album", "artist"]);
  f.table.selection.click(reference, {});
  expect(f.editor.selected()).toEqual([reference]);
  f.table.selection.click("track:@phemios/local/two", { ctrlKey: true });
  expect(f.editor.selected()).toHaveLength(2);
  f.table.selection.click(reference, {});
  f.table.selection.click("track:@phemios/local/two", { shiftKey: true });
  expect(f.editor.selected()).toHaveLength(2);
  expect(f.editor.includeExcluded()).toBe(true);
  f.editor.includeExclusions(false);
  expect(f.editor.includeExcluded()).toBe(false);
  expect(f.request).toHaveBeenCalledTimes(1);
});

it("edits only on separate clicks of one selected cell, retiring stale or modified gestures", async () => {
  const f = await tableFixture();
  const click = (timeStamp: number, detail = 1, modifiers = {}) => ({
    timeStamp,
    detail,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...modifiers,
  });
  expect(f.table.cellClick(reference, "title", click(100))).toBe(false);
  expect(f.editor.selected()).toEqual([reference]);
  expect(f.table.cellClick(reference, "title", click(200, 2))).toBe(false);
  expect(f.table.cellClick(reference, "title", click(800))).toBe(true);
  // Leaving an editor starts a fresh gesture; a different column needs its own first click.
  expect(f.table.cellClick(reference, "title", click(1500))).toBe(false);
  expect(f.table.cellClick(reference, "album", click(2100))).toBe(false);
  expect(f.table.cellClick(reference, "album", click(2700))).toBe(true);
  expect(f.table.cellClick(reference, "title", click(3400))).toBe(false);
  f.editor.select("none");
  f.editor.select("all");
  expect(f.table.cellClick(reference, "title", click(4100))).toBe(false);
  expect(
    f.table.cellClick("track:@phemios/local/two", "title", click(4800, 1, { ctrlKey: true })),
  ).toBe(false);
  expect(f.editor.selected()).toHaveLength(2);
  expect(f.table.cellClick(reference, "title", click(5500, 1, { shiftKey: true }))).toBe(false);
  expect(f.table.cellClick(reference, "title", click(6200))).toBe(false);
  expect(f.table.cellClick(reference, "title", click(6900))).toBe(true);
  f.setAccount(undefined);
  expect(f.table.cellClick(reference, "title", click(7600))).toBe(false);
});
