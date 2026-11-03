import { expect, it } from "vitest";
import { reorderHomeWidgets, stepHomeWidget } from "./layout";
import type { HomeWidgetLayout } from "./types";
const layout: HomeWidgetLayout[] = [
  { id: "profile", visible: true },
  { id: "genres", visible: false },
  { id: "clock", visible: true },
  { id: "weather", visible: true },
];
it("reorders visible cards without dropping hidden entries or replacing their settings", () => {
  const moved = reorderHomeWidgets(layout, "weather", "profile");
  expect(moved.map((row) => row.id)).toEqual(["weather", "profile", "genres", "clock"]);
  expect(moved.find((row) => row.id === "genres")).toBe(layout[1]);
  expect(new Set(moved.map((row) => row.id)).size).toBe(layout.length);
});
it("keyboard steps use visible neighbours and stop at the edges", () => {
  expect(stepHomeWidget(layout, "profile", 1).map((row) => row.id)).toEqual([
    "genres",
    "clock",
    "profile",
    "weather",
  ]);
  expect(stepHomeWidget(layout, "clock", -1).map((row) => row.id)).toEqual([
    "clock",
    "profile",
    "genres",
    "weather",
  ]);
  expect(stepHomeWidget(layout, "profile", -1)).toEqual(layout);
  expect(stepHomeWidget(layout, "weather", 1)).toEqual(layout);
});

it("keeps hidden placeholders reorderable when editing without making them visible", () => {
  const moved = stepHomeWidget(layout, "genres", -1, true);
  expect(moved.map((row) => row.id)).toEqual(["genres", "profile", "clock", "weather"]);
  expect(moved[0]!.visible).toBe(false);
});
