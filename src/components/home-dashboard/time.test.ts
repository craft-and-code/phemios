import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createHomeTime } from "./time";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("uses one visible clock and retires it for hidden documents, fixed previews and disposal", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 3, 12));
  let hidden = false,
    listener!: () => void,
    dispose!: () => void;
  const remove = vi.fn();
  vi.stubGlobal("document", {
    get hidden() {
      return hidden;
    },
    addEventListener: (_type: string, fn: () => void) => {
      listener = fn;
    },
    removeEventListener: remove,
  });
  const host = createRoot((end) => {
    dispose = end;
    const [fixed, setFixed] = createSignal<number>();
    return { setFixed, now: createHomeTime(fixed) };
  });
  const initial = host.now();
  vi.advanceTimersByTime(1000);
  expect(host.now()).toBe(initial + 1000);
  hidden = true;
  listener();
  expect(vi.getTimerCount()).toBe(0);
  hidden = false;
  listener();
  expect(vi.getTimerCount()).toBe(1);
  host.setFixed(123);
  expect(host.now()).toBe(123);
  expect(vi.getTimerCount()).toBe(0);
  host.setFixed(undefined);
  expect(vi.getTimerCount()).toBe(1);
  dispose();
  expect(vi.getTimerCount()).toBe(0);
  expect(remove).toHaveBeenCalled();
});
