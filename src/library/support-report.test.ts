import { expect, it, vi } from "vitest";
import type { requestAede } from "../platform/desktop";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import {
  readSupportLibrary,
  supportActivePlayback,
  supportOutputRoute,
  supportCatalogue,
  supportHostFacts,
  supportPlayback,
} from "./support-report";

it("retains system and catalogue facts without exposing filesystem, account or device identities", () => {
  const privateString = "unsafe-personal-fixture";
  const payload = JSON.parse(
    JSON.stringify({
      host: supportHostFacts({
        os: "macos",
        osVersion: "26.1",
        architecture: "aarch64",
        hostname: privateString,
        logicalCpus: 8,
        memoryBytes: 16000,
        appStorage: { freeBytes: 10, path: privateString },
        localCatalogue: { backend: "sqlite", sizeBytes: 1234, path: privateString },
      }),
      library: supportCatalogue({ tracks: 55, releases: 8, catalog_revision: privateString }),
      playback: supportPlayback(
        { transport: "pcm", underrun_frames: 16, device: privateString },
        "dsp",
      ),
    }),
  );
  expect(JSON.stringify(payload)).not.toContain(privateString);
  expect(payload).toEqual({
    host: {
      os: "macos",
      osVersion: "26.1",
      architecture: "aarch64",
      logicalCpus: 8,
      memoryBytes: 16000,
      freeBytes: 10,
      localCatalogue: { backend: "sqlite", sizeBytes: 1234 },
    },
    library: { tracks: 55, releases: 8 },
    playback: { transport: "pcm", selectedPolicy: "dsp", underrunFrames: 16 },
  });
});

it("reports only aggregate volume data and never invents the library segment", () => {
  const disk = (libraryBytes?: number) =>
    supportHostFacts({
      appStorage: { capacityBytes: 100, freeBytes: 25, libraryBytes, root: "/private" },
    }).diskUsage;
  expect(disk(20)).toEqual({
    capacityBytes: 100,
    freeBytes: 25,
    usedBytes: 75,
    libraryBytes: 20,
    systemAndOtherBytes: 55,
  });
  expect(disk(0)?.libraryBytes).toBe(0);
  expect(disk()?.libraryBytes).toBeUndefined();
  expect(disk(90)?.systemAndOtherBytes).toBeUndefined();
  expect(
    supportHostFacts({ appStorage: { capacityBytes: 10, freeBytes: 11 } }).diskUsage,
  ).toBeUndefined();
});

it("reports an active radio or podcast without exporting its identity", () => {
  expect(supportActivePlayback("paused", "playing", "idle")).toEqual({
    kind: "radio",
    status: "playing",
  });
  expect(supportActivePlayback("idle", "paused", "connecting")).toEqual({
    kind: "podcast",
    status: "connecting",
  });
  expect(supportActivePlayback("playing", "unexpected", "idle")).toEqual({
    kind: "music",
    status: "playing",
  });
});

const status = {
  status: "ok",
  api_version: 1,
  catalog_loaded: true,
  catalog_storage: "sqlite",
  capabilities: ["administrative_tasks_list"],
};
function checkLibrary(role: "admin" | "user", library: unknown, tasks?: unknown) {
  const fixture = diagnosticOwner("fixture");
  const owner = { ...fixture, account: { ...fixture.account, role } };
  const request = vi.fn(async (path: string) => {
    if (path === "/api/auth/v1/session") return { id: owner.account.id, enabled: true };
    if (path === "/api/v1/status") return status;
    if (path === "/api/v1/library") return library;
    return tasks;
  });
  return {
    result: readSupportLibrary(owner, "local", () => true, request as typeof requestAede),
    request,
  };
}

it("only confirms a database that responds to a valid catalogue read", async () => {
  const healthy = { tracks: 0, releases: 0, artists: 0 };
  const user = checkLibrary("user", healthy, []);
  await expect(user.result).resolves.toMatchObject({ database: "responding", analysis: undefined });
  expect(user.request.mock.calls.map(([path]) => path)).not.toContain("/api/admin/v1/tasks");
  await expect(checkLibrary("admin", { tracks: 0 }, []).result).resolves.toMatchObject({
    database: "unavailable",
    analysis: "idle",
  });
});

it("summarizes queued, active and idle tasks without exporting personal task output", async () => {
  const library = { tracks: 5, releases: 2, artists: 1 };
  for (const [tasks, expected] of [
    [[], "idle"],
    [[{ task_kind: "analysis", status: "queued" }], "queued"],
    [[{ task_kind: "analysis", status: "running", output: "/private/unfiltered" }], "analyzing"],
    [
      [
        { task_kind: "scan", status: "running" },
        { task_kind: "analysis", status: "running" },
      ],
      "scanning",
    ],
    [[{ task_kind: "library_generation_m3u", status: "running" }], "idle"],
    [[{ task_kind: "analysis", status: "bad" }], undefined],
  ] as const) {
    const reported = await checkLibrary("admin", library, tasks).result;
    expect(reported?.analysis).toBe(expected);
    expect(JSON.stringify(reported)).not.toContain("/private");
  }
});

it("reports original-file receiver playback without exporting endpoint or session identifiers", () => {
  expect(
    supportActivePlayback("idle", "idle", "idle", { status: "running", protocol: "googlecast" }),
  ).toEqual({ kind: "googlecast", status: "playing" });
  expect(
    supportActivePlayback("playing", "idle", "idle", { status: "running", protocol: "upnp" }),
  ).toEqual({ kind: "music", status: "playing" });
  expect(
    supportActivePlayback("idle", "idle", "idle", { status: "failed", protocol: "private-host" }),
  ).toEqual({ kind: "music", status: "idle" });
});

it("distinguishes explicit AirPlay selection from a system default observed later", () => {
  const outputs = [{ id: "private-device-id", default: true, airplay: true as const }];
  expect(supportOutputRoute({ status: "playing", device: "private-device-id" }, outputs)).toEqual({
    kind: "airplay",
    evidence: "selected_device",
  });
  expect(supportOutputRoute({ status: "playing", device: "" }, outputs)).toEqual({
    kind: "airplay",
    evidence: "current_system_default",
  });
  expect(supportOutputRoute({ status: "idle", device: "" }, outputs)).toBeUndefined();
  expect(
    supportOutputRoute({ status: "playing", device: "some-other-route" }, outputs),
  ).toBeUndefined();
  expect(supportOutputRoute({ status: "playing", device: "@hqplayer" }, outputs)).toEqual({
    kind: "hqplayer",
    evidence: "player",
  });
});
