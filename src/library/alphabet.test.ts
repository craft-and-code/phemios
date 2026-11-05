import { expect, it } from "vitest";
import { albumInitial, alphabetVisible, albumAlphabetTitle, alphabetOrder } from "./alphabet";
it("shows the rail at the configured boundary, excluding Cover Flow and explicit zero", () => {
  expect(alphabetVisible(999, 1000, false)).toBe(false);
  expect(alphabetVisible(1000, 1000, false)).toBe(true);
  expect(alphabetVisible(2000, 1000, true)).toBe(false);
  expect(alphabetVisible(2000, 0, false)).toBe(false);
  expect(albumInitial("Écoute")).toBe("E");
  expect(albumInitial("Œuvres")).toBe("O");
  expect(albumInitial("1984")).toBe("#");
});

it("admits album, boxset, compilation and composer catalogues while excluding other views", () => {
  for (const section of ["albums", "boxsets", "compilations", "composers"] as const) {
    expect(alphabetVisible(1000, 1000, false, section)).toBe(true);
    expect(alphabetVisible(999, 1000, false, section)).toBe(false);
    expect(alphabetVisible(1000, 1000, true, section)).toBe(false);
  }
  for (const section of ["genres", "countries"] as const)
    expect(alphabetVisible(1000, 1000, false, section)).toBe(false);
});

it("uses composer landmarks consistently with composer album order", () => {
  const album = { reference: "release:one", title: "Zénith" };
  const names = new Map([[album.reference, "Bach"]]);
  expect(albumInitial(albumAlphabetTitle("composers", album, names))).toBe("B");
  expect(albumInitial(albumAlphabetTitle("albums", album, names))).toBe("Z");
  expect(albumInitial(albumAlphabetTitle("composers", album))).toBe("#");
});

it("reverses all visible initials and retains the ordinary ordering for later visits", () => {
  expect(alphabetOrder(true)).toEqual([..."ZYXWVUTSRQPONMLKJIHGFEDCBA", "#"]);
  expect(alphabetOrder(false)).toEqual(["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]);
  expect(alphabetVisible(200, 200, false, "artists")).toBe(true);
});
