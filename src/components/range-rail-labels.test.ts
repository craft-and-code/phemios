import { expect, it } from "vitest";
import { rangeLabelEdges } from "./range-rail-labels";

it("shows both painted bounds when their rendered labels leave a readable gap", () => {
  expect(
    rangeLabelEdges(1, true, false, [
      [10, 38],
      [46, 74],
    ]),
  ).toEqual([0, 1]);
  expect(
    rangeLabelEdges(0, true, false, [
      [10, 38],
      [46, 74],
    ]),
  ).toEqual([0, 1]);
});

it.each([0, 1] as const)("keeps moving bound %s when labels would overlap", (edge) => {
  expect(
    rangeLabelEdges(edge, true, false, [
      [10, 38],
      [40, 68],
    ]),
  ).toEqual([edge]);
});

it("uses actual label widths instead of a fixed number of selected bars", () => {
  expect(
    rangeLabelEdges(1, true, false, [
      [10, 18],
      [30, 38],
    ]),
  ).toEqual([0, 1]);
  expect(
    rangeLabelEdges(1, true, false, [
      [0, 32],
      [22, 54],
    ]),
  ).toEqual([1]);
});

it.each([0, 1] as const)("retains only the individual thumb %s outside range painting", (edge) => {
  expect(
    rangeLabelEdges(edge, false, false, [
      [0, 20],
      [100, 120],
    ]),
  ).toEqual([edge]);
});

it("does not duplicate a collapsed bound and avoids colliding labels on a translated band", () => {
  expect(
    rangeLabelEdges(1, true, true, [
      [0, 20],
      [100, 120],
    ]),
  ).toEqual([1]);
  expect(
    rangeLabelEdges("both", true, false, [
      [0, 20],
      [100, 120],
    ]),
  ).toEqual([0, 1]);
  expect(
    rangeLabelEdges("both", true, false, [
      [0, 20],
      [10, 30],
    ]),
  ).toEqual([1]);
  expect(
    rangeLabelEdges(undefined, true, false, [
      [0, 20],
      [100, 120],
    ]),
  ).toEqual([]);
});

it("waits for valid label geometry before revealing the fixed anchor", () => {
  for (const geometry of [
    undefined,
    [
      [0, 0],
      [100, 100],
    ],
    [
      [NaN, 20],
      [100, 120],
    ],
    [
      [0, 20],
      [100, Infinity],
    ],
  ] as const)
    expect(rangeLabelEdges(0, true, false, geometry)).toEqual([0]);
});
