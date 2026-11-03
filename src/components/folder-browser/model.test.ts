import { describe, it, expect } from "vitest";
import {
  admitPage,
  selectEntries,
  visibleEntries,
  sizeLabel,
  type FolderEntry,
  type FolderPage,
} from "./model";
const root = { id: "r", rootId: "r", name: "Root" };
const e = (id: string, extra: Partial<FolderEntry> = {}): FolderEntry => ({
  ...root,
  id,
  name: id,
  parentId: "r",
  kind: "audio",
  ...extra,
});
const page = (entries: FolderEntry[] = []): FolderPage => ({
  location: { ...root, trail: [root] },
  entries,
  revision: "1",
  nextCursor: null,
});
describe("folder model", () => {
  it("keeps directories first, natural order, absent sizes last in either direction", () => {
    const values = [
      e("10", { size: 10 }),
      e("2", { size: 2 }),
      e("unknown"),
      e("folder", { kind: "directory" }),
    ];
    expect(visibleEntries(values, "", false, false, "name", false).map((v) => v.id)).toEqual([
      "folder",
      "2",
      "10",
      "unknown",
    ]);
    expect(visibleEntries(values, "", false, false, "size", true).map((v) => v.id)).toEqual([
      "folder",
      "10",
      "2",
      "unknown",
    ]);
    expect(values[0]?.id).toBe("10");
  });
  it("filters accents, hidden rows, and non-audio while retaining folders", () => {
    const values = [
      e("Équinoxe"),
      e("hidden", { hidden: true }),
      e("book", { kind: "pdf" }),
      e("folder", { kind: "directory" }),
    ];
    expect(visibleEntries(values, "equinoxe", false, false, "name", false)).toHaveLength(1);
    expect(visibleEntries(values, "", false, true, "name", false).map((v) => v.id)).toEqual([
      "folder",
      "Équinoxe",
    ]);
    expect(visibleEntries(values, "", true, false, "name", false)).toHaveLength(4);
  });
  it("selects reverse inclusive ranges and additive toggles without duplicates", () => {
    const ids = ["a", "b", "c", "d"];
    expect(selectEntries([], ids, "a", "c", true, false)).toEqual(["a", "b", "c"]);
    expect(selectEntries(["d"], ids, "b", "a", true, true)).toEqual(["d", "a", "b"]);
    expect(selectEntries(["a"], ids, "a", undefined, false, true)).toEqual([]);
    expect(selectEntries(["d"], ids, "missing", undefined, false, false)).toEqual(["d"]);
  });
  it("admits coherent opaque pages and labels sizes without inventing zero", () => {
    expect(() => admitPage(page([e("a")]), "r", "r")).not.toThrow();
    expect(sizeLabel(undefined)).toBe("—");
    expect(sizeLabel(0)).toBe("0 o");
    expect(sizeLabel(1024)).toBe("1 Kio");
  });
  it.each(["root", "parent", "duplicate", "cycle", "size", "revision", "cursor", "limit"])(
    "refuses invalid %s evidence",
    (kind) => {
      const p = page([e("a")]);
      if (kind === "root") p.location.rootId = "other";
      if (kind === "parent") p.entries = [e("a", { parentId: "other" })];
      if (kind === "duplicate") p.entries = [e("a"), e("a")];
      if (kind === "cycle") p.location.trail = [root, root];
      if (kind === "size") p.entries = [e("a", { size: NaN })];
      if (kind === "revision") p.revision = "";
      if (kind === "cursor") p.nextCursor = "";
      if (kind === "limit") p.entries = Array.from({ length: 201 }, (_, i) => e(String(i)));
      expect(() => admitPage(p, "r", "r")).toThrow();
    },
  );
  it("rejects duplicate pagination and changing revisions", () => {
    const prior = page([e("a")]);
    expect(() => admitPage(page([e("a")]), "r", "r", prior)).toThrow();
    expect(() => admitPage({ ...page([e("b")]), revision: "2" }, "r", "r", prior)).toThrow(
      /changé/,
    );
  });
  it("admits semantically equal trails regardless of object property order", () => {
    const prior = page([e("a")]);
    const next: FolderPage = {
      ...page([e("b")]),
      location: {
        name: "Root",
        rootId: "r",
        id: "r",
        trail: [{ name: "Root", rootId: "r", id: "r" }],
      },
    };
    expect(() => admitPage(next, "r", "r", prior)).not.toThrow();
  });
});

it("does not treat malformed access flags as an allowed folder", () => {
  const bad = e("folder", { kind: "directory", readable: "false" as unknown as boolean });
  expect(() => admitPage(page([bad]), "r", "r")).toThrow();
});
