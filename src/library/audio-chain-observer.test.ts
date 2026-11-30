import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createAudioChainObserver } from "./audio-chain-observer";
import { chainFixture } from "./audio-chain-test-fixtures";
const settle = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("polls once for multiple visible users, clears on close and ignores late retired-account responses", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false });
  let resolve!: (r: unknown) => void;
  const read = vi.fn(
    () =>
      new Promise<unknown>((yes) => {
        resolve = yes;
      }),
  );
  let dispose!: () => void, setOwner!: (s: unknown) => void;
  const observer = createRoot((cleanup) => {
    dispose = cleanup;
    const [owner, set] = createSignal<unknown>({});
    setOwner = () => set({});
    return createAudioChainObserver({ owner, route: () => "local", read });
  });
  try {
    await settle();
    expect(read).not.toHaveBeenCalled();
    const a = observer.watch();
    await settle();
    const b = observer.watch();
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    setOwner({});
    await settle();
    resolve({ audio_chain: chainFixture(), status: "playing" });
    await settle();
    expect(observer.observation().chain).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
    resolve({ status: "idle" });
    await settle();
    expect(observer.observation().state).toBe("idle");
    a();
    await settle();
    b();
    await settle();
    await vi.advanceTimersByTimeAsync(3000);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});
it("retires old local evidence immediately on a media handoff and skips hidden-window work", async () => {
  vi.useFakeTimers();
  const doc = { hidden: false };
  vi.stubGlobal("document", doc);
  const read = vi.fn(async () => ({ audio_chain: chainFixture(), status: "paused" }));
  let dispose!: () => void, setRoute!: (r: "local" | "media") => void;
  const observer = createRoot((cleanup) => {
    dispose = cleanup;
    const [route, set] = createSignal<"local" | "media">("local");
    setRoute = set;
    return createAudioChainObserver({ owner: () => true, route, read });
  });
  try {
    const stop = observer.watch();
    await settle();
    expect(observer.observation().chain).not.toBeNull();
    setRoute("media");
    expect(observer.observation().chain).toBeNull();
    await settle();
    expect(observer.observation().state).toBe("unknown");
    doc.hidden = true;
    const calls = read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(read).toHaveBeenCalledTimes(calls);
    stop();
  } finally {
    dispose();
  }
});
it("expires the displayed evidence while a native refresh is stuck", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false });
  const read = vi
    .fn()
    .mockResolvedValueOnce({ audio_chain: chainFixture(), status: "playing" })
    .mockImplementation(() => new Promise(() => {}));
  let dispose!: () => void;
  const observer = createRoot((cleanup) => {
    dispose = cleanup;
    return createAudioChainObserver({ owner: () => true, route: () => "local", read });
  });
  try {
    observer.watch();
    await settle();
    expect(observer.observation().chain).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(observer.observation().chain).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});
it("invalidates hidden evidence immediately and refreshes on return without duplicate reads", async () => {
  vi.useFakeTimers();
  let changed!: () => void;
  const doc = {
    hidden: false,
    addEventListener: vi.fn((_event: string, cb: () => void) => {
      changed = cb;
    }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("document", doc);
  const read = vi.fn(async () => ({ audio_chain: chainFixture(), status: "playing" }));
  let dispose!: () => void;
  const observer = createRoot((cleanup) => {
    dispose = cleanup;
    return createAudioChainObserver({ owner: () => true, route: () => "local", read });
  });
  try {
    const stop = observer.watch();
    await settle();
    expect(observer.observation().chain).not.toBeNull();
    doc.hidden = true;
    changed();
    expect(observer.observation().chain).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(read).toHaveBeenCalledTimes(1);
    doc.hidden = false;
    changed();
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(observer.observation().chain).not.toBeNull();
    stop();
    expect(doc.removeEventListener).toHaveBeenCalled();
  } finally {
    dispose();
  }
});
