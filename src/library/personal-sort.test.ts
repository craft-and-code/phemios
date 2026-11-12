import { expect, it } from "vitest";
import { sortedPersonalRows } from "./personal-sort";
import { taggedTrackWindow } from "./tag-catalog";

it("orders a whole tagged selection before fetching the ten cards on its first page", async () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    reference: `track:${index}`,
    title: index === 11 ? "À l’aube" : index === 10 ? undefined : `Titre ${index}`,
    date: index === 10 ? undefined : 30 - index,
  }));
  const order = (mode: "added" | "alphabetical", reverse: boolean) =>
    sortedPersonalRows(
      rows,
      mode,
      reverse,
      (row) => row.title,
      (row) => row.date,
    );
  expect(order("added", false)[0]?.reference).toBe("track:11");
  expect(order("added", true)[0]?.reference).toBe("track:0");
  expect(order("alphabetical", true).at(-1)?.reference).toBe("track:10");
  const sorted = order("alphabetical", false);
  expect(sorted[0]).toBe(rows[11]);
  const visible = await taggedTrackWindow(
    sorted.map((row) => row.reference),
    0,
    async (reference) => reference,
  );
  expect(visible).toHaveLength(10);
  expect(visible[0]?.reference).toBe("track:11");
});
