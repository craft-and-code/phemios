import { afterEach, expect, it, vi } from "vitest";
import { mediaSleepTarget } from "./sleep-fade";
afterEach(() => vi.useRealTimers());
it("reaches silence before pausing without writing a volume preference", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  let current = true;
  const gain = vi.fn(),
    pause = vi.fn(() => {
      current = false;
    });
  const pending = mediaSleepTarget({ current: () => current, gain, pause }).fade(
    10000,
    new AbortController().signal,
  );
  await vi.advanceTimersByTimeAsync(5000);
  expect(gain).toHaveBeenLastCalledWith(0.5);
  expect(pause).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  await pending;
  expect(gain).toHaveBeenLastCalledWith(0);
  expect(pause).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("cancelling restores transient gain only on the original voice", async () => {
  vi.useFakeTimers();
  const gain = vi.fn(),
    pause = vi.fn(),
    controller = new AbortController();
  const pending = mediaSleepTarget({ current: () => true, gain, pause }).fade(
    10000,
    controller.signal,
  );
  const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(1000);
  controller.abort();
  await rejected;
  expect(gain).toHaveBeenLastCalledWith(1);
  expect(pause).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("replacing the voice retires the envelope without touching the new audio", async () => {
  vi.useFakeTimers();
  let current = true;
  const gain = vi.fn(),
    pause = vi.fn();
  const pending = mediaSleepTarget({ current: () => current, gain, pause }).fade(
    10000,
    new AbortController().signal,
  );
  const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  const count = gain.mock.calls.length;
  current = false;
  await vi.advanceTimersByTimeAsync(25);
  await rejected;
  expect(gain).toHaveBeenCalledTimes(count);
  expect(pause).not.toHaveBeenCalled();
});

it.each([-86400000, 86400000])(
  "keeps the media fade duration when wall time jumps by %s ms",
  async (jump) => {
    vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(100000000);
    const gain = vi.fn(),
      pause = vi.fn();
    const pending = mediaSleepTarget({ current: () => true, gain, pause }).fade(
      10000,
      new AbortController().signal,
    );
    await vi.advanceTimersByTimeAsync(2500);
    vi.setSystemTime(Date.now() + jump);
    await vi.advanceTimersByTimeAsync(25);
    expect(gain.mock.lastCall?.[0]).toBeCloseTo(0.7475, 6);
    expect(pause).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(7475);
    await pending;
    expect(pause).toHaveBeenCalledOnce();
  },
);

it("counts audible radio time across buffering before pausing at zero", async () => {
  vi.useFakeTimers();
  let played = 120000;
  const gain = vi.fn(),
    pause = vi.fn();
  const pending = mediaSleepTarget({
    current: () => true,
    gain,
    pause,
    playedMs: () => played,
  }).fade(10000, new AbortController().signal);
  played += 4000;
  await vi.advanceTimersByTimeAsync(10000);
  expect(gain).toHaveBeenLastCalledWith(0.6, 6000);
  expect(pause).not.toHaveBeenCalled();
  played += 6000;
  await vi.advanceTimersByTimeAsync(25);
  await pending;
  expect(gain).toHaveBeenNthCalledWith(gain.mock.calls.length - 1, 0, 0);
  expect(pause).toHaveBeenCalledOnce();
});
