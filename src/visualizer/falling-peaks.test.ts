import { expect, it } from "vitest";
import { createFallingPeaks } from "./falling-peaks";
it("holds a white crest, accelerates its fall and fades it without retriggering a steady bar", () => {
  const model = createFallingPeaks();
  model.observe([0.9], 0, "one");
  const rows = model.step(0);
  expect(rows[0]!.height).toBe(0.9);
  model.observe([0.1], 20, "one");
  model.step(0.1);
  expect(rows[0]!.height).toBe(0.9);
  model.step(0.1);
  const a = rows[0]!.height;
  model.step(0.1);
  const b = rows[0]!.height;
  model.step(0.1);
  expect(b - rows[0]!.height).toBeGreaterThan(0.9 - a);
  for (let i = 0; i < 30; i++) {
    model.observe([0.1], 30 + i * 100, "one");
    expect(model.step(0.1)).toBe(rows);
  }
  expect(rows[0]!.opacity).toBe(0);
  model.observe([0.8], 4000, "one");
  expect(rows[0]!.opacity).toBe(1);
  expect(rows[0]!.height).toBe(0.8);
});
it("retires old crests on a source replacement or seek and clamps invalid levels", () => {
  const model = createFallingPeaks();
  model.observe([1], 500, "one");
  model.observe([0.2, NaN, Infinity, -1, 4], 100, "one");
  expect(model.step(0)[0]!.height).toBe(0.2);
  model.observe([0.3], 110, "two");
  const rows = model.step(0);
  expect(rows).toHaveLength(24);
  expect(rows[0]!.height).toBe(0.3);
  expect(rows.slice(1).every((r) => r.height === 0 && r.opacity === 0)).toBe(true);
});
