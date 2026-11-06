import { enrichmentOptions } from "./enrichment";
import { completeEnrichmentLaunch } from "./enrichment";
import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
import {
  startSourceEnrichment,
  startEnrichment,
  visibleEnrichmentJobs,
  hasActiveEnrichment,
} from "./enrichment";
it("uses the same operation for both sources and retains a partial failure without duplicating accepted work", async () => {
  const start = vi.fn(async (source: string) => {
    if (source === "server") throw new Error("Update required");
    return { task_id: 7 };
  });
  expect(await startEnrichment(["local", "server"], start)).toEqual([
    { source: "local", task: 7 },
    { source: "server", error: "Error: Update required" },
  ]);
  expect(start.mock.calls).toEqual([["local"], ["server"]]);
});

it("refuses legacy Discogs jobs and late source sessions before any mutation", async () => {
  vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
  await expect(startSourceEnrichment("local", { discogs: true }, () => true)).rejects.toThrow(
    /Discogs/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["fetch_discogs"] });
  await expect(startSourceEnrichment("server", { discogs: true }, () => false)).rejects.toThrow(
    /Session/,
  );
  expect(requestAede).toHaveBeenCalledTimes(1);
  await startSourceEnrichment("local", { discogs: true, labels: true }, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/admin/v1/fetch",
    {},
    "POST",
    { discogs: true, labels: true },
    "local",
  );
});

it("does not attach an accepted job to an account replaced during the POST", async () => {
  let current = true;
  vi.mocked(requestAede).mockImplementation(async () => {
    current = false;
    return { task_id: 9 };
  });
  await expect(startSourceEnrichment("server", { summaries: true }, () => current)).rejects.toThrow(
    /Session/,
  );
});

it("identifies new artists before the selected families within one server-owned task", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["fetch_musicbrainz_first"] })
    .mockResolvedValueOnce({ task_id: 12 });
  expect(
    await startSourceEnrichment(
      "server",
      { musicbrainz: true, covers: true, fanart: true, yes: true },
      () => true,
    ),
  ).toEqual({ task_id: 12 });
  expect(requestAede).toHaveBeenNthCalledWith(1, "/api/v1/status", {}, "GET", undefined, "server");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/admin/v1/fetch",
    {},
    "POST",
    { musicbrainz: true, covers: true, fanart: true, yes: true },
    "server",
  );
});

it("refuses an old server instead of silently skipping initial identification", async () => {
  vi.mocked(requestAede).mockClear();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["fetch_discogs"] });
  await expect(
    startSourceEnrichment("server", { musicbrainz: true, summaries: true }, () => true),
  ).rejects.toThrow(/MusicBrainz/);
  expect(requestAede).toHaveBeenCalledTimes(1);
});

it("starts a local-only fingerprint job on the selected source after checking support", async () => {
  vi.mocked(requestAede).mockReset();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["fetch_musicbrainz_first"] })
    .mockResolvedValueOnce({ capabilities: ["fingerprint_job"] })
    .mockResolvedValueOnce({ task_id: 23 });
  const options = { fingerprint: true };
  await expect(startSourceEnrichment("local", options, () => true)).rejects.toThrow(/Chromaprint/);
  expect(requestAede).toHaveBeenCalledTimes(1);
  await expect(startSourceEnrichment("server", options, () => true)).resolves.toEqual({
    task_id: 23,
  });
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/admin/v1/fingerprint",
    {},
    "POST",
    {},
    "server",
  );
});

it("keeps every running enrichment plus only the three latest finished jobs", () => {
  const jobs = [
    { task_id: 1, kind: "fetch", status: "running" as const },
    { task_id: 2, kind: "fetch", status: "completed" as const },
    { task_id: 3, kind: "fetch", status: "failed" as const },
    { task_id: 4, kind: "fetch", status: "cancelled" as const },
    { task_id: 5, kind: "fetch", status: "completed" as const },
    { task_id: 6, kind: "fingerprint", status: "queued" as const, tracking_error: "Offline" },
    { task_id: 7, kind: "analyze", status: "running" as const },
  ];
  expect(visibleEnrichmentJobs(jobs).map((job) => job.task_id)).toEqual([6, 1, 5, 4, 3]);
  expect(hasActiveEnrichment(jobs)).toBe(true);
  expect(hasActiveEnrichment(jobs.filter((job) => job.task_id === 6))).toBe(true);
  expect(hasActiveEnrichment(jobs.filter((job) => [2, 7].includes(job.task_id)))).toBe(false);
  expect(jobs.length).toBe(7);
});

it.each(["acknowledgement", "failure"])(
  "does not overwrite successor settings feedback with a late enrichment %s",
  async (outcome) => {
    let current = true,
      finish!: (value: Awaited<ReturnType<typeof startEnrichment>>) => void,
      reject!: (error: Error) => void;
    let message = "Original settings";
    const pending = completeEnrichmentLaunch({
      current: () => current,
      launch: () =>
        new Promise((resolve, fail) => {
          finish = resolve;
          reject = fail;
        }),
      confirm: () => {
        message = "Former enrichment result";
      },
      failure: () => {
        message = "Former enrichment error";
      },
    });
    current = false;
    message = "Successor settings saved";
    if (outcome === "failure") reject(new Error("Old account error"));
    else finish([{ source: "server", task: 42 }]);
    await pending;
    expect(message).toBe("Successor settings saved");
  },
);

it("keeps current launch outcomes while ignoring duplicate and already-retired submissions", async () => {
  const result = [{ source: "server" as const, task: 42 }];
  const launch = vi.fn<() => Promise<typeof result | undefined>>(async () => result);
  const confirm = vi.fn(),
    failure = vi.fn();
  let current = true;
  const options = { current: () => current, launch, confirm, failure };
  await completeEnrichmentLaunch(options);
  expect(confirm).toHaveBeenCalledExactlyOnceWith(result);
  launch.mockRejectedValueOnce(new Error("Current launch error"));
  await completeEnrichmentLaunch(options);
  expect(failure.mock.calls[0]?.[0]).toEqual(new Error("Current launch error"));
  launch.mockResolvedValueOnce(undefined);
  await completeEnrichmentLaunch(options);
  expect(confirm).toHaveBeenCalledOnce();
  current = false;
  await completeEnrichmentLaunch(options);
  expect(launch).toHaveBeenCalledTimes(3);
});

it.each([
  { fanart: true, discogs: false, labels: true },
  { fanart: false, discogs: true, labels: true },
  { fanart: false, discogs: false, labels: false },
])(
  "identifies labels only for requested Fanart/Discogs enrichment (%o)",
  ({ fanart, discogs, labels }) => {
    expect(
      enrichmentOptions({
        summaries: false,
        discography: false,
        covers: true,
        lyrics: false,
        fanart,
        discogs,
      }),
    ).toEqual({
      musicbrainz: true,
      summaries: false,
      discography: false,
      covers: true,
      images: true,
      lyrics: false,
      fanart,
      discogs,
      labels,
      yes: true,
    });
  },
);
