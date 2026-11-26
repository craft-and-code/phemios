import { expect, it } from "vitest";
import { nextCoverageSort, initialCoverageSort } from "./coverage-sort";
it("starts in album order, keeps column reversal and starts numeric columns descending", () => {
  expect(initialCoverageSort).toEqual({ column: "title", direction: "asc" });
  const missing = nextCoverageSort(initialCoverageSort, "missing");
  expect(missing).toEqual({ column: "missing", direction: "desc" });
  expect(nextCoverageSort(missing, "missing")).toEqual({
    column: "missing",
    direction: "asc",
  });
  expect(nextCoverageSort(initialCoverageSort, "title")).toEqual({
    column: "title",
    direction: "desc",
  });
  expect(nextCoverageSort(missing, "title")).toEqual({ column: "title", direction: "asc" });
  expect(nextCoverageSort({ column: "title", direction: "asc" }, "failed")).toEqual({
    column: "failed",
    direction: "desc",
  });
});
