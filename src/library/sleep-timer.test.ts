import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSleepTimer, type SleepTarget } from "./sleep-timer";
let dispose = () => {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(0);
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
});
function fixture(target?: SleepTarget, unavailable?: () => string) {
  return createRoot((cleanup) => {
    dispose = cleanup;
    const [owner, setOwner] = createSignal(1);
    const timer = createSleepTimer({
      identity: owner,
      target: () => target,
      ...(unavailable ? { unavailable } : {}),
    });
    return { ...timer, setOwner };
  });
}
it("validates whole positive minutes before replacing a running timer", () => {
  const timer = fixture();
  for (const minutes of ["15", "30", "45", "60", "120", "7"]) {
    expect(timer.start(minutes)).toBe(true);
    expect(timer.remainingMs()).toBe(Number(minutes) * 60000);
  }
  for (const invalid of ["", "0", "-1", "1.5", "1e2", " 15", "Infinity", "9999999999999999"])
    expect(timer.start(invalid)).toBe(false);
  expect(timer.phase()).toBe("running");
  expect(timer.remainingMs()).toBe(7 * 60000);
});
it("captures current playback only once at expiry and requests a ten-second fade", async () => {
  let finish!: () => void;
  const fade = vi.fn(
    (_duration: number, _signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const timer = fixture({ fade });
  timer.start("1");
  await vi.advanceTimersByTimeAsync(59999);
  expect(fade).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(fade).toHaveBeenCalledOnce();
  expect(fade.mock.calls[0]![0]).toBe(10000);
  expect(timer.phase()).toBe("fading");
  await vi.advanceTimersByTimeAsync(5000);
  expect(timer.remainingMs()).toBe(5000);
  finish();
  await Promise.resolve();
  expect(timer.phase()).toBe("idle");
  expect(timer.remainingMs()).toBe(0);
});
it("expires silently when no voice is playing", async () => {
  const timer = fixture();
  timer.start("1");
  await vi.advanceTimersByTimeAsync(60000);
  expect(timer.phase()).toBe("idle");
  expect(timer.error()).toBe("");
  expect(vi.getTimerCount()).toBe(0);
});
it("cancels the fade on account changes and retires delayed old failures", async () => {
  let reject!: (reason: Error) => void;
  const fade = vi.fn(
    (_duration: number, _signal: AbortSignal) =>
      new Promise<void>((_, failure) => {
        reject = failure;
      }),
  );
  const timer = fixture({ fade });
  timer.start("1");
  await vi.advanceTimersByTimeAsync(60000);
  const signal = fade.mock.calls[0]![1];
  timer.setOwner(2);
  await Promise.resolve();
  expect(signal.aborted).toBe(true);
  expect(timer.phase()).toBe("idle");
  timer.start("15");
  reject(Error("Old owner"));
  await Promise.resolve();
  await Promise.resolve();
  expect(timer.error()).toBe("");
  expect(timer.phase()).toBe("running");
});
it("cancel and disposal retire outstanding timers, with explicit unavailable errors", async () => {
  const fade = vi.fn(async () => {}),
    timer = fixture({ fade }, () => "Unavailable");
  expect(timer.start("1")).toBe(false);
  expect(timer.error()).toBe("Unavailable");
  const active = fixture({ fade });
  active.start("1");
  active.cancel();
  await vi.advanceTimersByTimeAsync(60000);
  expect(fade).not.toHaveBeenCalled();
  active.start("1");
  dispose();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([-86400000, 86400000])(
  "keeps elapsed sleep duration when wall time jumps by %s ms",
  async (jump) => {
    const fade = vi.fn(async () => {}),
      timer = fixture({ fade });
    expect(timer.start("1")).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    vi.setSystemTime(Date.now() + jump);
    await vi.advanceTimersByTimeAsync(250);
    expect(timer.remainingMs()).toBe(49750);
    expect(fade).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(49750);
    expect(fade).toHaveBeenCalledOnce();
  },
);

it("retires an invalid replacement error when the retained timer completes successfully", async () => {
  const timer = fixture({ fade: async () => {} });
  expect(timer.start("1")).toBe(true);
  expect(timer.start("invalid")).toBe(false);
  expect(timer.error()).not.toBe("");
  await vi.advanceTimersByTimeAsync(60000);
  expect(timer.phase()).toBe("idle");
  expect(timer.error()).toBe("");
});
