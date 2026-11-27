import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createListenBrainz, parseListenBrainzStatus } from "./listenbrainz";
import { getRuntimeInfo, listenBrainzRequest } from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ getRuntimeInfo: vi.fn(), listenBrainzRequest: vi.fn() }));
const empty = {
  configured: false,
  username: null,
  enabled: false,
  pending: 0,
  sent: 0,
  last_sent_at: null,
  retry_at: 0,
  error: null,
};
const enabled = { ...empty, configured: true, username: "listener-lb", enabled: true };
const owner = (id: string): AccountSession => ({
  server: "https://music.example.invalid",
  nativeSession: id,
  account: { id, username: id, role: "user" },
});
const settle = async () => {
  for (let n = 0; n < 30; n++) await Promise.resolve();
};
let dispose = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(getRuntimeInfo)
    .mockReset()
    .mockResolvedValue({
      bridgeVersion: 1,
      name: "Phémios",
      version: "test",
      native: true,
      capabilities: ["listenbrainz_v1"],
    });
  vi.mocked(listenBrainzRequest).mockReset().mockResolvedValue(empty);
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
});
it("does no automatic delivery without opt-in and stops idle polling when there is no queue", async () => {
  const session = owner("listener");
  const service = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (source) => (source === "local" ? session : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  expect(service.status("local")).toEqual(empty);
  await vi.advanceTimersByTimeAsync(90_000);
  expect(listenBrainzRequest).toHaveBeenCalledTimes(1);
  vi.mocked(listenBrainzRequest).mockResolvedValue(enabled);
  await service.change("local", { action: "set_enabled", enabled: true });
  await vi.advanceTimersByTimeAsync(90_000);
  expect(listenBrainzRequest).toHaveBeenCalledTimes(2);
});
it("collects a final confirmed checkpoint even after playback has stopped", async () => {
  const session = owner("listener"),
    [checkpoint, setCheckpoint] = createSignal<string>();
  vi.mocked(listenBrainzRequest).mockResolvedValue(enabled);
  createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (source) => (source === "local" ? session : undefined),
      checkpoint,
      playing: () => false,
    });
  });
  await settle();
  setCheckpoint("confirmed-stop");
  await settle();
  expect(listenBrainzRequest).toHaveBeenLastCalledWith("local", session, { action: "sync" });
});
it("coalesces checkpoints arriving during a pending native operation", async () => {
  const session = owner("listener"),
    [checkpoint, setCheckpoint] = createSignal<string>();
  vi.mocked(listenBrainzRequest).mockResolvedValue(enabled);
  createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (source) => (source === "local" ? session : undefined),
      checkpoint,
      playing: () => false,
    });
  });
  await settle();
  let finish!: (value: unknown) => void;
  vi.mocked(listenBrainzRequest).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  setCheckpoint("first");
  await settle();
  setCheckpoint("stop");
  await settle();
  expect(listenBrainzRequest).toHaveBeenCalledTimes(2);
  finish(enabled);
  await settle();
  expect(listenBrainzRequest).toHaveBeenCalledTimes(3);
});
it("retires a delayed reply after the account changes and never reuses its configuration", async () => {
  const first = owner("first"),
    second = owner("second"),
    [session, setSession] = createSignal(first);
  let finish!: (value: unknown) => void;
  vi.mocked(listenBrainzRequest)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(empty);
  const service = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (source) => (source === "local" ? session() : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  setSession(second);
  await settle();
  finish(enabled);
  await settle();
  expect(service.status("local")).toEqual(empty);
  expect(listenBrainzRequest).toHaveBeenLastCalledWith("local", second, { action: "read" });
  expect(service.busy("local")).toBe(false);
});
it("does not invoke an older native host", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "old",
    native: true,
  });
  const session = owner("listener");
  const service = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (source) => (source === "local" ? session : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  expect(service.supported()).toBe(false);
  expect(listenBrainzRequest).not.toHaveBeenCalled();
});
it("validates the public status and retains only non-secret fields", () => {
  expect(parseListenBrainzStatus({ ...enabled, token: "must-not-be-retained" })).toEqual(enabled);
  for (const invalid of [
    null,
    {},
    { ...empty, enabled: true },
    { ...enabled, pending: 513 },
    { ...enabled, sent: -1 },
    { ...enabled, username: "" },
  ])
    expect(() => parseListenBrainzStatus(invalid)).toThrow();
});

it("retains current-owner native storage errors", async () => {
  const session = owner("listener");
  vi.mocked(listenBrainzRequest).mockRejectedValue(Error("Private store unreadable"));
  const service = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (s) => (s === "local" ? session : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  expect(service.error("local")).toContain("Private store unreadable");
  expect(service.status("local")).toBeUndefined();
});
it("waits out provider backoff while idle rather than refreshing the account session", async () => {
  const session = owner("listener");
  vi.mocked(listenBrainzRequest).mockResolvedValue({
    ...enabled,
    pending: 1,
    retry_at: Math.floor(Date.now() / 1000) + 3600,
    error: "Provider unavailable",
  });
  createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (s) => (s === "local" ? session : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  await vi.advanceTimersByTimeAsync(90_000);
  expect(listenBrainzRequest).toHaveBeenCalledTimes(1);
});

it("reports native capability discovery errors instead of hiding their cause", async () => {
  vi.mocked(getRuntimeInfo).mockRejectedValue(Error("Native bridge unavailable"));
  const session = owner("listener");
  const service = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenBrainz({
      native: true,
      session: (s) => (s === "local" ? session : undefined),
      checkpoint: () => undefined,
      playing: () => false,
    });
  });
  await settle();
  expect(service.error("local")).toContain("Native bridge unavailable");
});
