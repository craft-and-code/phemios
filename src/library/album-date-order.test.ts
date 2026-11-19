import { expect, it } from "vitest";
import { compareAlbumDates } from "./album-date-order";

it("orders release dates across libraries and keeps undated albums last when reversed", () => {
  const rows = [
    { reference: "release:server/a", title: "A", year: 2020, releaseDate: "2020-08-16" },
    { reference: "release:local/b", title: "B", year: 2020, releaseDate: "2020-01-15" },
    { reference: "release:local/c", title: "C", year: null },
    { reference: "release:server/d", title: "D", year: 1979 },
  ];
  const titles = (reverse: boolean) =>
    [...rows].sort((a, b) => compareAlbumDates(a, b, reverse, "fr")).map((row) => row.title);
  expect(titles(false)).toEqual(["D", "B", "A", "C"]);
  expect(titles(true)).toEqual(["A", "B", "D", "C"]);
});
