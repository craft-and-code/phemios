import { expect, it } from "vitest";
import { nextArtworkIndex } from "./artwork-priority";
it("promotes newly visible Home artwork after the in-flight item without dropping background work", () => {
  const rows = ["logo", "other-cover", "home-cover", "portrait"],
    priority = new Set(["home-cover"]),
    seen: string[] = [];
  seen.push(rows[0]!);
  for (let cursor = 1; cursor < rows.length; cursor++) {
    const index = nextArtworkIndex(rows, cursor, priority, (row) => row);
    [rows[cursor], rows[index]] = [rows[index]!, rows[cursor]!];
    const row = rows[cursor]!;
    priority.delete(row);
    seen.push(row);
  }
  expect(seen).toEqual(["logo", "home-cover", "other-cover", "portrait"]);
  expect(new Set(seen).size).toBe(rows.length);
  expect(nextArtworkIndex(rows, 2, new Set(["absent"]), (row) => row)).toBe(2);
});
