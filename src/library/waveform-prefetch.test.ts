import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createWaveformPrefetch } from "./waveform-prefetch";
import { idlePlayback, type PlaybackState } from "./playback-state";
afterEach(() => vi.useRealTimers());
it("prepares the next real occurrence despite frequent clock polls and cancels on pause/disposal", async () => {
  vi.useFakeTimers();
  const prefetch = vi.fn(),
    cache = { prefetch };
  const held = createRoot((dispose) => {
    const [state, setState] = createSignal<PlaybackState>({
      ...idlePlayback,
      status: "playing",
      index: 4,
    });
    const [queue, setQueue] = createSignal([
      { index: 4, reference: "track:one" },
      { index: 2, reference: "track:two" },
    ]);
    createWaveformPrefetch({ state, queue, ready: () => true, cache: () => cache });
    return { state, setState, setQueue, dispose };
  });
  for (let i = 0; i < 12; i++) {
    await vi.advanceTimersByTimeAsync(100);
    held.setState((row) => ({ ...row, position_ms: i * 100 }));
  }
  expect(prefetch).toHaveBeenCalledExactlyOnceWith("track:two");
  held.setQueue([
    { index: 4, reference: "track:one" },
    { index: 3, reference: "track:three" },
  ]);
  await vi.advanceTimersByTimeAsync(400);
  held.setState((row) => ({ ...row, status: "paused" }));
  await vi.advanceTimersByTimeAsync(1000);
  expect(prefetch).toHaveBeenCalledOnce();
  held.setState((row) => ({ ...row, status: "playing" }));
  held.dispose();
  await vi.advanceTimersByTimeAsync(1000);
  expect(prefetch).toHaveBeenCalledOnce();
});
it("does not pre-read a physical CD and follows repeat-one/all choices", async () => {
  vi.useFakeTimers();
  const prefetch = vi.fn(),
    cache = { prefetch };
  const held = createRoot((dispose) => {
    const [state, setState] = createSignal<PlaybackState>({
      ...idlePlayback,
      status: "playing",
      index: 1,
      repeat: "all",
    });
    const [queue, setQueue] = createSignal([
      { index: 0, reference: "track:first" },
      { index: 1, reference: "track:last" },
    ]);
    createWaveformPrefetch({ state, queue, ready: () => true, cache: () => cache });
    return { setState, setQueue, dispose };
  });
  await vi.advanceTimersByTimeAsync(1000);
  expect(prefetch).toHaveBeenCalledExactlyOnceWith("track:first");
  held.setState((row) => ({ ...row, repeat: "one" }));
  await vi.advanceTimersByTimeAsync(1000);
  expect(prefetch).toHaveBeenCalledOnce();
  held.setState((row) => ({ ...row, repeat: "all" }));
  held.setQueue([
    { index: 0, reference: "track:cd/0000000000000001/1" },
    { index: 1, reference: "track:last" },
  ]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(prefetch).toHaveBeenCalledOnce();
  held.dispose();
});
