import { expect, it } from "vitest";
import { moodRefreshForJob, validFeatureProgress } from "./mood-features";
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

it("bounds whole-library integrity progress independently of an album", () => {
  const row = { phase: "integrity", done: 1, total: 200_000, analyzed: 1, reused: 0, failed: 0 };
  expect(validFeatureProgress(row)).toBe(true);
  expect(validFeatureProgress({ ...row, total: 200_001 })).toBe(false);
  expect(validFeatureProgress({ ...row, done: 2 })).toBe(false);
});

it("refreshes the first page as measured or reused tracks become available", () => {
  const starting = {
    task_id: 7,
    status: "running" as const,
    progress: {
      phase: "analyzing" as const,
      done: 0,
      total: 4,
      analyzed: 0,
      reused: 0,
      failed: 0,
    },
  };
  const failed = { ...starting, progress: { ...starting.progress, done: 1, failed: 1 } };
  const analyzed = { ...starting, progress: { ...failed.progress, done: 2, analyzed: 1 } };
  const reused = { ...starting, progress: { ...analyzed.progress, done: 3, reused: 1 } };
  expect(moodRefreshForJob(starting, failed, 0)).toBeUndefined();
  expect(moodRefreshForJob(failed, analyzed, 0)).toBe("current-page");
  expect(moodRefreshForJob(analyzed, reused, 0)).toBe("current-page");
  expect(moodRefreshForJob(analyzed, reused, 50)).toBeUndefined();
  expect(moodRefreshForJob(reused, { ...reused, status: "completed" }, 50)).toBe("first-page");
});
