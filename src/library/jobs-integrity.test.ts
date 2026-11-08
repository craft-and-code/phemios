import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createJobs } from "./jobs";
import { requireLibraryTools } from "./library-tools";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("./library-tools", () => ({ requireLibraryTools: vi.fn() }));
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));

it("retires old integrity admission without blocking or releasing the replacement login", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  const first = { account: { role: "admin" }, nativeSession: "old" } as AccountSession;
  const second = { ...first, nativeSession: "replacement" };
  const [owner, setOwner] = createSignal(first);
  let releaseOld!: () => void;
  const oldCapability = new Promise<void>((resolve) => {
    releaseOld = resolve;
  });
  let acceptNew!: (value: { task_id: number; status: "queued" }) => void;
  const newSubmission = new Promise<{ task_id: number; status: "queued" }>((resolve) => {
    acceptNew = resolve;
  });
  vi.mocked(requireLibraryTools).mockReturnValueOnce(oldCapability).mockResolvedValue(undefined);
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status" ? { capabilities: [] } : newSubmission,
  );
  let dispose!: () => void;
  const jobs = createRoot((cleanup) => {
    dispose = cleanup;
    return createJobs(() => true, {
      session: (source) => (source === "server" ? owner() : undefined),
      changed: async () => {},
    });
  });
  try {
    const old = jobs.startIntegrity("server", "resume", true);
    const oldRejected = expect(old).rejects.toThrow("Session invalide");
    setOwner(second);
    const replacement = jobs.startIntegrity("server", "resume", true);
    const completed = expect(replacement).resolves.toBeUndefined();
    await Promise.resolve();
    await Promise.resolve();
    expect(
      vi.mocked(requestAede).mock.calls.filter((c) => c[0].endsWith("/integrity")),
    ).toHaveLength(1);
    releaseOld();
    await oldRejected;
    // A late finally from the previous login must not release the replacement's admission.
    await expect(jobs.startIntegrity("server", "all", false)).rejects.toThrow("déjà en cours");
    acceptNew({ task_id: 9, status: "queued" });
    await completed;
    expect(jobs.jobs()).toMatchObject([{ task_id: 9, source: "server", kind: "integrity_check" }]);
  } finally {
    releaseOld();
    acceptNew({ task_id: 9, status: "queued" });
    dispose();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  }
});
