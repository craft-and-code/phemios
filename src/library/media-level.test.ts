import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createMediaLevel } from "./media-level";
afterEach(() => vi.useRealTimers());
it("measures the playing station samples, resets on pause/retune and stops sampling after unmount", () => {
  vi.useFakeTimers();
  let dispose!: () => void, level!: () => number, select!: (value: string | undefined) => void;
  let volume = 0.25;
  const sample = vi.fn((buffer: Float32Array) => {
    buffer.fill(volume);
    return true;
  });
  createRoot((end) => {
    dispose = end;
    const [reference, setReference] = createSignal<string>();
    select = setReference;
    level = createMediaLevel(reference, sample);
  });
  expect(level()).toBe(0);
  vi.advanceTimersByTime(200);
  expect(sample).not.toHaveBeenCalled();
  select("station:one");
  vi.advanceTimersByTime(100);
  expect(level()).toBeCloseTo(0.25);
  volume = 0.75;
  vi.advanceTimersByTime(100);
  expect(level()).toBeCloseTo(0.75);
  select("station:two");
  expect(level()).toBe(0);
  select(undefined);
  vi.advanceTimersByTime(200);
  expect(level()).toBe(0);
  const count = sample.mock.calls.length;
  dispose();
  vi.advanceTimersByTime(200);
  expect(sample).toHaveBeenCalledTimes(count);
});
