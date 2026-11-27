import { afterEach, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import { createSessionIdle } from "./session-idle";
import type { SourceId } from "./sources";
import type { AccountSession } from "./server";
const owner: AccountSession = {
  server: "https://music.example",
  nativeSession: "1",
  account: { id: "one", username: "One", role: "user" },
};
let cleanup = () => {};
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function setup(value: unknown = 5) {
  vi.useFakeTimers();
  let playing!: ReturnType<typeof createSignal<boolean>>;
  let sessions!: ReturnType<typeof createSignal<{ source: SourceId; owner: AccountSession }[]>>;
  const events = new EventTarget();
  const disconnect = vi.fn(async () => {
      sessions[1]([]);
    }),
    keepAlive = vi.fn(async () => {}),
    storage = { getItem: () => JSON.stringify(value), setItem: vi.fn() };
  const controller = createRoot((dispose) => {
    cleanup = dispose;
    playing = createSignal(false);
    sessions = createSignal<{ source: SourceId; owner: AccountSession }[]>([
      { source: "local", owner },
    ]);
    return createSessionIdle({
      sessions: sessions[0],
      playing: playing[0],
      disconnect,
      keepAlive,
      storage,
      events,
      now: () => Date.now(),
    });
  });
  return { events, controller, disconnect, keepAlive, storage, playing, sessions };
}
it("expires after actual user inactivity while background keepalives do not reset the deadline", async () => {
  const test = setup();
  await vi.advanceTimersByTimeAsync(299000);
  expect(test.disconnect).not.toHaveBeenCalled();
  expect(test.keepAlive).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(test.disconnect).toHaveBeenCalledExactlyOnceWith("local", owner);
});
it("resets on user activity and grants a full delay after playback stops", async () => {
  const test = setup();
  await vi.advanceTimersByTimeAsync(240000);
  test.events.dispatchEvent(new Event("keydown"));
  await vi.advanceTimersByTimeAsync(240000);
  expect(test.disconnect).not.toHaveBeenCalled();
  test.playing[1](true);
  await vi.advanceTimersByTimeAsync(600000);
  expect(test.disconnect).not.toHaveBeenCalled();
  test.playing[1](false);
  await vi.advanceTimersByTimeAsync(299000);
  expect(test.disconnect).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(test.disconnect).toHaveBeenCalledOnce();
});
it("never expires when disabled, persists explicit choices and rejects corrupt values", async () => {
  const test = setup(0);
  await vi.advanceTimersByTimeAsync(7200000);
  expect(test.disconnect).not.toHaveBeenCalled();
  test.controller.setMinutes(15);
  expect(test.storage.setItem).toHaveBeenCalledWith("phemios.session-idle.v1", "15");
  expect(() => test.controller.setMinutes(-1)).toThrow();
});
it("resets the clock on account replacement and cleans up timers and events", async () => {
  const test = setup();
  await vi.advanceTimersByTimeAsync(240000);
  test.sessions[1]([{ source: "local", owner: { ...owner, nativeSession: "2" } }]);
  await vi.advanceTimersByTimeAsync(240000);
  expect(test.disconnect).not.toHaveBeenCalled();
  cleanup();
  await vi.advanceTimersByTimeAsync(600000);
  expect(test.disconnect).not.toHaveBeenCalled();
});

it("does not count a failed background keepalive as user activity", async () => {
  const test = setup();
  test.keepAlive.mockRejectedValue(Error("Offline"));
  await vi.advanceTimersByTimeAsync(300000);
  expect(test.disconnect).toHaveBeenCalledExactlyOnceWith("local", owner);
});

it.each(["local", "server"] as const)(
  "keeps only the automatic local administrator out of idle logout (%s)",
  async (source) => {
    const test = setup();
    const automatic = {
      ...owner,
      account: { id: "local", username: "phemios-local", role: "admin" as const },
    };
    test.sessions[1]([{ source, owner: automatic }]);
    await vi.advanceTimersByTimeAsync(600000);
    if (source === "local") {
      expect(test.disconnect).not.toHaveBeenCalled();
      expect(test.keepAlive).toHaveBeenCalled();
    } else expect(test.disconnect).toHaveBeenCalledExactlyOnceWith("server", automatic);
  },
);
it("starts the idle deadline after the generated administrator gets a personal password", async () => {
  const test = setup();
  test.sessions[1]([
    {
      source: "local",
      owner: { ...owner, account: { id: "local", username: "phemios-local", role: "admin" } },
    },
  ]);
  await vi.advanceTimersByTimeAsync(600000);
  expect(test.disconnect).not.toHaveBeenCalled();
  const personal = {
    ...owner,
    nativeSession: "personal",
    account: { id: "local", username: "Operator", role: "admin" as const },
  };
  test.sessions[1]([{ source: "local", owner: personal }]);
  await vi.advanceTimersByTimeAsync(299000);
  expect(test.disconnect).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(test.disconnect).toHaveBeenCalledExactlyOnceWith("local", personal);
});

it("ignores a late keepalive failure from the preceding account", async () => {
  const test = setup();
  let fail!: (reason: Error) => void;
  test.keepAlive.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  await vi.advanceTimersByTimeAsync(60000);
  test.sessions[1]([{ source: "local", owner: { ...owner, nativeSession: "new-login" } }]);
  fail(Error("Previous account unavailable"));
  await Promise.resolve();
  await Promise.resolve();
  expect(test.controller.error()).toBe("");
});
it("clears previous connection feedback on account replacement", async () => {
  const test = setup();
  test.keepAlive.mockRejectedValueOnce(Error("Previous connection failed"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(test.controller.error()).toContain("Previous connection failed");
  test.sessions[1]([{ source: "local", owner: { ...owner, nativeSession: "new-login" } }]);
  expect(test.controller.error()).toBe("");
});

it("preserves invalid device-setting feedback across account replacement", () => {
  const test = setup("invalid");
  const message = test.controller.error();
  expect(message).not.toBe("");
  test.sessions[1]([{ source: "local", owner: { ...owner, nativeSession: "new-login" } }]);
  expect(test.controller.error()).toBe(message);
});
it("clears a transient connection failure after a successful current keepalive", async () => {
  const test = setup();
  test.keepAlive.mockRejectedValueOnce(Error("Temporary outage"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(test.controller.error()).toContain("Temporary outage");
  await vi.advanceTimersByTimeAsync(60000);
  expect(test.controller.error()).toBe("");
});

it("keeps the server session alive when the local keepalive fails, without hiding the failure", async () => {
  const test = setup(0);
  const remote = { ...owner, nativeSession: "remote-login" };
  test.sessions[1]([
    { source: "local", owner },
    { source: "server", owner: remote },
  ]);
  test.keepAlive.mockRejectedValueOnce(Error("Local engine unavailable"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(test.keepAlive).toHaveBeenCalledTimes(2);
  expect(test.keepAlive).toHaveBeenCalledWith("server", remote);
  expect(test.controller.error()).toContain("Local engine unavailable");
  await vi.advanceTimersByTimeAsync(60000);
  expect(test.controller.error()).toBe("");
});

it("attempts idle logout for both sources even when the first source refuses", async () => {
  const test = setup();
  const remote = { ...owner, nativeSession: "remote-login" };
  test.sessions[1]([
    { source: "local", owner },
    { source: "server", owner: remote },
  ]);
  test.disconnect.mockResolvedValue(undefined).mockRejectedValueOnce(Error("Local logout refused"));
  await vi.advanceTimersByTimeAsync(300000);
  expect(test.disconnect).toHaveBeenCalledTimes(2);
  expect(test.disconnect).toHaveBeenCalledWith("server", remote);
  expect(test.controller.error()).toContain("Local logout refused");
});

it("drops a retired source's failure while completing the other source's keepalive", async () => {
  const test = setup(0);
  const remote = { ...owner, nativeSession: "remote-login" };
  test.sessions[1]([
    { source: "local", owner },
    { source: "server", owner: remote },
  ]);
  let finish!: () => void;
  test.keepAlive
    .mockRejectedValueOnce(Error("Previous local login unavailable"))
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
  await vi.advanceTimersByTimeAsync(60000);
  expect(finish).toBeTypeOf("function");
  test.sessions[1]([
    { source: "local", owner: { ...owner, nativeSession: "new-local-login" } },
    { source: "server", owner: remote },
  ]);
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(test.controller.error()).toBe("");
  expect(test.keepAlive).toHaveBeenCalledWith("server", remote);
});
