import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createConnectionProbe, measureConnection } from "./connection-probe";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import type { requestAede } from "../platform/desktop";
const owner = diagnosticOwner("fixture");
afterEach(() => vi.useRealTimers());
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

it("measures sequential authenticated responses and counts refusals without claiming packet loss", async () => {
  vi.useFakeTimers();
  const delays = [10, 30, 20, 40, 50, 60, 70, 80];
  let index = 0,
    active = 0,
    maximum = 0;
  const progress: number[] = [];
  const request = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        const sample = index++;
        maximum = Math.max(maximum, ++active);
        setTimeout(() => {
          active--;
          if (sample === 2) reject(Error("busy"));
          else resolve({ id: owner.account.id, enabled: true });
        }, delays[sample]);
      }),
  );
  const done = measureConnection(
    owner,
    "server",
    () => true,
    (n) => progress.push(n),
    request as typeof requestAede,
  );
  await vi.runAllTimersAsync();
  expect(await done).toMatchObject({
    attempts: 8,
    failures: 1,
    minimumMs: 10,
    maximumMs: 80,
    medianMs: 50,
    variationMs: 12,
  });
  expect(maximum).toBe(1);
  expect(progress).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(request.mock.calls).toHaveLength(8);
  expect(
    (request.mock.calls as unknown[][]).every(
      (args) => args[0] === "/api/auth/v1/session" && args[4] === "server" && args[5] === owner,
    ),
  ).toBe(true);
});

it("stops new dispatch after its budget and leaves all-failed latency unknown", async () => {
  vi.useFakeTimers();
  const request = vi.fn(
    () => new Promise((_, reject) => setTimeout(() => reject(Error("unreachable")), 16000)),
  );
  const done = measureConnection(
    owner,
    "server",
    () => true,
    () => {},
    request as typeof requestAede,
  );
  await vi.runAllTimersAsync();
  const result = await done;
  expect(result).toMatchObject({ attempts: 1, failures: 1 });
  expect(result?.medianMs).toBeUndefined();
  expect(result?.variationMs).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
});

it("never runs automatically and retires a cancelled or replaced login without overlapping its pending request", async () => {
  for (const replace of [false, true]) {
    let resolve!: (value: unknown) => void;
    const request = vi.fn(
      () =>
        new Promise((yes) => {
          resolve = yes;
        }),
    );
    const [session, setSession] = createSignal(owner);
    let dispose!: () => void;
    const probe = createRoot((cleanup) => {
      dispose = cleanup;
      return createConnectionProbe(
        () => ({ owner: session(), source: "server" }),
        request as typeof requestAede,
      );
    });
    await settle();
    expect(request).not.toHaveBeenCalled();
    const done = probe.run();
    await settle();
    if (replace) setSession(diagnosticOwner("replacement"));
    else probe.cancel();
    await settle();
    await probe.run();
    expect(request).toHaveBeenCalledTimes(1);
    expect(probe.pending()).toBe(true);
    resolve({ id: owner.account.id, enabled: true });
    await done;
    expect(probe.result()).toBeUndefined();
    expect(probe.pending()).toBe(false);
    expect(probe.running()).toBe(false);
    dispose();
  }
});

it("discards progress and results after disposal and refuses mismatched successful responses", async () => {
  vi.useFakeTimers();
  const request = vi.fn().mockResolvedValue({ id: "another-account", enabled: true });
  const done = measureConnection(
    owner,
    "server",
    () => true,
    () => {},
    request as typeof requestAede,
  );
  await vi.runAllTimersAsync();
  expect(await done).toMatchObject({ attempts: 8, failures: 8 });
  let dispose!: () => void, resolve!: (value: unknown) => void;
  const pending = vi.fn(
    () =>
      new Promise((yes) => {
        resolve = yes;
      }),
  );
  const probe = createRoot((cleanup) => {
    dispose = cleanup;
    return createConnectionProbe(
      () => ({ owner, source: "server" }),
      pending as typeof requestAede,
    );
  });
  await settle();
  const running = probe.run();
  await settle();
  dispose();
  resolve({ id: owner.account.id, enabled: true });
  await running;
  expect(probe.result()).toBeUndefined();
  expect(probe.progress()).toBe(0);
  expect(pending).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "restores a temporary pause after success or cancellation (%s) ",
  async (cancel) => {
    vi.useFakeTimers();
    let leased = true;
    const resume = vi.fn(async () => {
      leased = false;
    });
    const pause = vi.fn(async () => ({ current: () => leased, resume }));
    const request = vi.fn().mockResolvedValue({ id: owner.account.id, enabled: true });
    let dispose!: () => void;
    const probe = createRoot((cleanup) => {
      dispose = cleanup;
      return createConnectionProbe(
        () => ({ owner, source: "server" }),
        request as typeof requestAede,
        pause,
      );
    });
    await settle();
    const done = probe.run();
    await settle();
    if (cancel) probe.cancel();
    await vi.runAllTimersAsync();
    await done;
    expect(pause).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(probe.result()?.attempts).toBe(cancel ? undefined : 8);
    dispose();
  },
);

it.each(["owner", "playback"] as const)(
  "does not resume a replaced %s or dispatch more requests after replacement",
  async (kind) => {
    let resolve!: (value: unknown) => void,
      paused = true;
    const [session, setSession] = createSignal(owner);
    const resume = vi.fn(async () => {}),
      request = vi.fn(
        () =>
          new Promise((yes) => {
            resolve = yes;
          }),
      );
    let dispose!: () => void;
    const probe = createRoot((cleanup) => {
      dispose = cleanup;
      return createConnectionProbe(
        () => ({ owner: session(), source: "server" }),
        request as typeof requestAede,
        async () => ({ current: () => paused, resume }),
      );
    });
    await settle();
    const done = probe.run();
    await settle();
    if (kind === "owner") setSession(diagnosticOwner("replacement"));
    else paused = false;
    resolve({ id: owner.account.id, enabled: true });
    await done;
    expect(request).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
    expect(probe.result()).toBeUndefined();
    dispose();
  },
);

it("sends no probe if pausing fails and keeps a failed resumption actionable", async () => {
  vi.useFakeTimers();
  let phase = "pause";
  const request = vi.fn().mockResolvedValue({ id: owner.account.id, enabled: true });
  let dispose!: () => void;
  const probe = createRoot((cleanup) => {
    dispose = cleanup;
    return createConnectionProbe(
      () => ({ owner, source: "server" }),
      request as typeof requestAede,
      async () => {
        if (phase === "pause") throw Error("Pause refused");
        return {
          current: () => true,
          resume: async () => {
            throw Error("Resume refused");
          },
        };
      },
    );
  });
  await settle();
  await probe.run();
  expect(request).not.toHaveBeenCalled();
  expect(probe.error()).toBe("Pause refused");
  phase = "resume";
  const done = probe.run();
  await vi.runAllTimersAsync();
  await done;
  expect(probe.result()?.attempts).toBe(8);
  expect(probe.error()).toBe("Resume refused");
  expect(probe.pending()).toBe(false);
  dispose();
});
