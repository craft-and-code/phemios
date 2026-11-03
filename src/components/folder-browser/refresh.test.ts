import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRefreshIndicator } from "./refresh";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
it("keeps a fast refresh visible for at least one second and refuses repeated clicks", () => {
  createRoot((dispose) => {
    const request = vi.fn();
    const indicator = createRefreshIndicator(() => false, request);
    indicator.run();
    indicator.run();
    expect(request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(999);
    expect(indicator.active()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(indicator.active()).toBe(false);
    dispose();
  });
});
it("keeps rotating during a slow read without reactivating for later navigation", () => {
  let dispose!: () => void;
  const [reading, setReading] = createSignal(false);
  const indicator = createRoot((d) => {
    dispose = d;
    return createRefreshIndicator(reading, () => setReading(true));
  });
  indicator.run();
  vi.advanceTimersByTime(1500);
  expect(indicator.active()).toBe(true);
  setReading(false);
  expect(indicator.active()).toBe(false);
  setReading(true);
  expect(indicator.active()).toBe(false);
  dispose();
});
it("retires its minimum-duration timer when the toolbar is disposed", () => {
  let dispose!: () => void;
  const indicator = createRoot((d) => {
    dispose = d;
    return createRefreshIndicator(
      () => false,
      () => {},
    );
  });
  indicator.run();
  expect(vi.getTimerCount()).toBe(1);
  dispose();
  expect(vi.getTimerCount()).toBe(0);
});
