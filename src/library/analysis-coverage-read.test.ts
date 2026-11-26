import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { createAnalysisCoverage } from "./analysis-coverage-read";
import { initialCoverageSort } from "./coverage-sort";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import type { Job } from "./jobs";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const settle = async () => {
  for (let step = 0; step < 12; step++) await Promise.resolve();
};

it("reads analysis coverage with the captured owner once per local completion", async () => {
  const request = vi.mocked(requestAede).mockImplementation(async (path) =>
    path.endsWith("/status")
      ? { capabilities: ["analysis_coverage", "analysis_coverage_sort"] }
      : {
          items: [],
          total: 0,
          offset: 0,
          limit: 50,
          scanned_at: 1,
          summary: { files: 0, current: 0, stale: 0, failed: 0, missing: 0 },
        },
  );
  const session = diagnosticOwner("local");
  const scope = {
    session,
    source: "local" as const,
    offset: 0,
    sort: initialCoverageSort,
    query: "",
  };
  const [jobs, setJobs] = createSignal<Job[]>([]);
  const state = createRoot((dispose) => ({
    dispose,
    coverage: createAnalysisCoverage(() => scope, jobs),
  }));
  try {
    await settle();
    expect(state.coverage.current()?.total).toBe(0);
    expect(request.mock.calls.map((args) => [args[0], args[4], args[5]])).toEqual([
      ["/api/v1/status", "local", session],
      ["/api/v1/presentation/analysis", "local", session],
    ]);
    expect(request.mock.calls[1]?.[1]).toMatchObject({ sort: "title", direction: "asc" });
    const active = { task_id: 1, kind: "analyze", source: "local", status: "running" } as const;
    const other = { task_id: 1, kind: "analyze", source: "server", status: "completed" } as const;
    setJobs([active]);
    setJobs([{ ...active }, other]);
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    setJobs([{ ...active, status: "completed" }, other]);
    await settle();
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls.at(-1)?.[0]).toBe("/api/v1/presentation/analysis");
  } finally {
    state.dispose();
  }
});
