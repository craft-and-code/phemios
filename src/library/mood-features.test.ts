import { expect, it } from "vitest";
import { validFeatureProgress } from "./mood-features";
it("refuses invented progress and preserves legacy task replies", () => {
  const row = { phase: "analyzing", done: 3, total: 5, analyzed: 1, reused: 1, failed: 1 };
  expect(validFeatureProgress(undefined)).toBe(true);
  expect(validFeatureProgress(row)).toBe(true);
  for (const invalid of [
    { ...row, total: 2 },
    { ...row, failed: 0 },
    { ...row, done: NaN },
    { ...row, phase: "fake" },
    { ...row, total: 16385 },
  ])
    expect(validFeatureProgress(invalid)).toBe(false);
});

it("keeps large portrait progress without accepting invalid counters", () => {
  const row = {
    phase: "portraits",
    total: 20_000,
    done: 19_999,
    analyzed: 19_997,
    reused: 0,
    failed: 2,
  };
  expect(validFeatureProgress(row)).toBe(true);
  expect(validFeatureProgress({ ...row, total: 19_998 })).toBe(false);
  expect(validFeatureProgress({ ...row, analyzed: 19_998 })).toBe(false);
});
