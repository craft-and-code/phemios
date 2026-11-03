import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { bindPlaybackClose, waitForPlaybackPause } from "./playback-close";
import { listenForPlaybackClose, finishPlaybackClose } from "../platform/desktop";
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("../platform/desktop", () => ({
  listenForPlaybackClose: vi.fn(),
  finishPlaybackClose: vi.fn(),
}));
let dispose = () => {};
afterEach(() => {
  dispose();
  vi.resetAllMocks();
});
it("waits for the pause acknowledgement, then saves before authorizing native exit", async () => {
  let close!: (ticket: number) => Promise<void>, ack!: () => void;
  const unlisten = vi.fn().mockResolvedValue(undefined);
  vi.mocked(listenForPlaybackClose).mockImplementation(async (callback) => {
    close = callback;
    return unlisten;
  });
  const events: string[] = [];
  const pause = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        ack = () => {
          events.push("paused");
          resolve();
        };
      }),
  );
  const save = vi.fn(() => {
    events.push("saved");
  });
  vi.mocked(finishPlaybackClose).mockImplementation(async () => {
    events.push("exit");
  });
  const failure = vi.fn();
  createRoot((cleanup) => {
    dispose = cleanup;
    bindPlaybackClose({ pause, save, failure });
  });
  await Promise.resolve();
  const pending = close(42);
  expect(save).not.toHaveBeenCalled();
  ack();
  await pending;
  expect(events).toEqual(["paused", "saved", "exit"]);
  expect(finishPlaybackClose).toHaveBeenCalledWith(42);
  expect(failure).not.toHaveBeenCalled();
  dispose();
  expect(unlisten).toHaveBeenCalledOnce();
});
it("still checkpoints and closes when pause fails, while exposing the failure", async () => {
  let close!: (ticket: number) => Promise<void>;
  vi.mocked(listenForPlaybackClose).mockImplementation(async (callback) => {
    close = callback;
    return async () => {};
  });
  const error = Error("Pause refused"),
    save = vi.fn(),
    failure = vi.fn();
  createRoot((cleanup) => {
    dispose = cleanup;
    bindPlaybackClose({
      pause: async () => {
        throw error;
      },
      save,
      failure,
    });
  });
  await Promise.resolve();
  await close(3);
  expect(save).toHaveBeenCalledOnce();
  expect(failure).toHaveBeenCalledWith(error);
  expect(finishPlaybackClose).toHaveBeenCalledWith(3);
});
it("retires a late registration without leaving a listener after reload", async () => {
  let ready!: (cleanup: () => Promise<void>) => void;
  vi.mocked(listenForPlaybackClose).mockImplementation(
    () =>
      new Promise((resolve) => {
        ready = resolve;
      }),
  );
  const unlisten = vi.fn().mockResolvedValue(undefined);
  createRoot((cleanup) => {
    dispose = cleanup;
    bindPlaybackClose({ pause: vi.fn(), save: vi.fn(), failure: vi.fn() });
  });
  dispose();
  ready(unlisten);
  await Promise.resolve();
  expect(unlisten).toHaveBeenCalledOnce();
});

it("does not treat command admission as acknowledgement of the consumed pause clock", async () => {
  vi.useFakeTimers();
  let status = "playing",
    finished = false;
  const pause = vi.fn(async () => {});
  const refresh = vi.fn(async () => {
    status = "paused";
  });
  try {
    const pending = waitForPlaybackPause({
      busy: () => false,
      status: () => status,
      pause,
      refresh,
    }).then(() => {
      finished = true;
    });
    await Promise.resolve();
    expect(pause).toHaveBeenCalledOnce();
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(25);
    await pending;
    expect(refresh).toHaveBeenCalledOnce();
    expect(finished).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("waits for the asynchronous account checkpoint before authorizing exit", async () => {
  let close!: (ticket: number) => Promise<void>, saved!: () => void;
  vi.mocked(listenForPlaybackClose).mockImplementation(async (callback) => {
    close = callback;
    return async () => {};
  });
  createRoot((cleanup) => {
    dispose = cleanup;
    bindPlaybackClose({
      pause: async () => {},
      save: () =>
        new Promise<void>((done) => {
          saved = done;
        }),
      failure: vi.fn(),
    });
  });
  await Promise.resolve();
  const pending = close(9);
  await Promise.resolve();
  expect(finishPlaybackClose).not.toHaveBeenCalled();
  saved();
  await pending;
  expect(finishPlaybackClose).toHaveBeenCalledExactlyOnceWith(9);
});
