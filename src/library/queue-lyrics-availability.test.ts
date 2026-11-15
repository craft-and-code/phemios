import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { createLyricsTiming } from "./lyrics-timing";
import { createQueueLyricAvailability } from "./queue-lyrics-availability";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
it("retains known lyric timing only for the exact current account", async () => {
  let change!: (value: AccountSession) => void, dispose!: () => void;
  const owner: AccountSession = {
    server: "https://example.invalid",
    account: { id: "first", username: "first", role: "admin" },
  };
  vi.mocked(requestAede).mockImplementation(
    async (_path, query, _method, _body, _source, session) => ({
      track: query?.track ?? "",
      lyrics: {
        source: "sidecar",
        synced: session?.account.id === "first",
        lines: [{ at_ms: session?.account.id === "first" ? 1000 : null, text: "Fictional words" }],
      },
    }),
  );
  const state = createRoot((clean) => {
    dispose = clean;
    const [session, setSession] = createSignal(owner);
    change = setSession;
    return createQueueLyricAvailability({
      queue: () => [{ reference: "track:one" }],
      sessionFor: session,
      jobs: () => [],
    });
  });
  await vi.waitFor(() => expect(state.available("track:one")).toBe(true));
  expect(state.synced("track:one")).toBe(true);
  const other = { ...owner, account: { ...owner.account, id: "second" } };
  change(other);
  expect(state.synced("track:one")).toBeUndefined();
  await vi.waitFor(() => expect(state.synced("track:one")).toBe(false));
  dispose();
});

it("rechecks a reopened queue using summaries and shares the new timing with track views", async () => {
  let dispose!: () => void;
  const owner: AccountSession = {
    server: "https://example.invalid",
    account: { id: "first", username: "first", role: "admin" },
  };
  const timing = createLyricsTiming();
  let synced = true;
  const reference = "track:one";
  vi.mocked(requestAede)
    .mockClear()
    .mockImplementation(async (path, query) => {
      if (path.endsWith("/status")) return { capabilities: ["lyrics_timing_summary"] };
      expect(query).toEqual({ track: reference, summary: "true" });
      return { track: reference, available: true, synced };
    });
  const queue = createRoot((clean) => {
    dispose = clean;
    return createQueueLyricAvailability({
      timing,
      queue: () => [{ reference }],
      sessionFor: () => owner,
      jobs: () => [],
    });
  });
  try {
    await vi.waitFor(() => expect(queue.synced(reference)).toBe(true));
    expect(timing.current(reference, owner)?.synced).toBe(true);
    synced = false;
    queue.revalidate();
    expect(queue.synced(reference)).toBe(true);
    await vi.waitFor(() => expect(queue.synced(reference)).toBe(false));
    expect(timing.current(reference, owner)?.synced).toBe(false);
    expect(
      vi.mocked(requestAede).mock.calls.filter(([path]) => path.endsWith("/status")),
    ).toHaveLength(1);
  } finally {
    dispose();
  }
});
