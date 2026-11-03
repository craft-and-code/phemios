import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nativeSleepTarget } from "./sleep-playback";
import { idlePlayback, type PlaybackState } from "./playback-state";
import { playbackControl } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  playbackControl: vi.fn(async () => {}),
  isNative: () => true,
  getRuntimeInfo: vi.fn(),
}));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
function fixture() {
  let state: PlaybackState = {
    ...idlePlayback,
    status: "playing",
    queue_id: 1,
    sleep_token: 7,
    sleep_fading: true,
  };
  return {
    state: () => state,
    change: (patch: Partial<PlaybackState>) => {
      state = { ...state, ...patch };
    },
    action: vi.fn(async () => true),
    error: () => "",
  };
}
it("waits for native pause confirmation without rewriting user volume", async () => {
  const player = fixture(),
    pending = nativeSleepTarget(player).fade(10000, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(10000);
  player.change({ status: "paused" });
  await vi.advanceTimersByTimeAsync(50);
  await pending;
  expect(player.action).toHaveBeenCalledExactlyOnceWith("sleep_fade", 10000);
  expect(playbackControl).not.toHaveBeenCalled();
  expect(player.state().volume).toBe(idlePlayback.volume);
});
it("cancelling uses the token-protected native command even if ordinary transport is busy", async () => {
  const player = fixture(),
    abort = new AbortController(),
    pending = nativeSleepTarget(player).fade(10000, abort.signal);
  const failed = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(100);
  abort.abort();
  await vi.advanceTimersByTimeAsync(50);
  await failed;
  expect(playbackControl).toHaveBeenCalledExactlyOnceWith("sleep_cancel", 7);
});
it("a newer queue is never paused or cancelled by an older timer", async () => {
  const player = fixture(),
    pending = nativeSleepTarget(player).fade(10000, new AbortController().signal);
  const failed = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(100);
  player.change({ queue_id: 2 });
  await vi.advanceTimersByTimeAsync(50);
  await failed;
  expect(playbackControl).not.toHaveBeenCalled();
});
it("an unconfirmed native fade is visibly retired after the bounded wait", async () => {
  const player = fixture(),
    pending = nativeSleepTarget(player).fade(10000, new AbortController().signal);
  const failed = expect(pending).rejects.toThrow("confirmée");
  await vi.advanceTimersByTimeAsync(15100);
  await failed;
  expect(playbackControl).toHaveBeenCalledExactlyOnceWith("sleep_cancel", 7);
});

it("bounds native pause confirmation even if the wall clock moves backwards", async () => {
  const player = fixture(),
    pending = nativeSleepTarget(player).fade(10000, new AbortController().signal);
  const failed = expect(pending).rejects.toThrow("confirmée");
  await vi.advanceTimersByTimeAsync(1000);
  vi.setSystemTime(-86400000);
  await vi.advanceTimersByTimeAsync(14100);
  await failed;
  expect(playbackControl).toHaveBeenCalledExactlyOnceWith("sleep_cancel", 7);
});
