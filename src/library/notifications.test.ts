import {
  createNotifications,
  notificationText,
  notificationPreview,
  createNotificationLifetime,
} from "./notifications";
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRoot, createSignal } from "solid-js";
afterEach(() => vi.useRealTimers());

function fixture() {
  const data = new Map<string, string>();
  let time = 1700000000000;
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
  const center = createNotifications(storage, () => time);
  const publish = (message = "Connection refused") =>
    center.publish({ title: "AirPlay", kind: "error", message });
  return { data, storage, center, publish, advance: (delta = 1001) => (time += delta) };
}
describe("account notification history", () => {
  it("keeps exactly the latest 50 messages across restart, but never restores old toasts", () => {
    const f = fixture();
    f.center.activate("alice");
    for (let i = 0; i < 60; i++) {
      f.publish(`Error ${i}`);
      f.advance();
    }
    expect(f.center.entries()).toHaveLength(50);
    expect(f.center.entries()[0]?.message).toBe("Error 59");
    expect(f.center.entries()[49]?.message).toBe("Error 10");
    const restarted = createNotifications(f.storage);
    restarted.activate("alice");
    expect(restarted.entries()).toEqual(f.center.entries());
    expect(restarted.toasts()).toEqual([]);
  });
  it("isolates accounts, remote authorities and retired publishers, including Alice → Bob → Alice", () => {
    const f = fixture();
    f.center.activate("alice");
    const old = f.center.identity();
    f.publish();
    f.center.activate("bob");
    expect(f.center.entries()).toEqual([]);
    expect(
      f.center.publish({ kind: "error", title: "Old", message: "Private failure" }, old),
    ).toBeUndefined();
    f.publish("Bob");
    f.center.activate("alice");
    expect(f.center.entries()[0]?.message).toBe("Connection refused");
    expect(f.center.publish({ kind: "error", title: "Old", message: "Late" }, old)).toBeUndefined();
    f.center.activate(undefined);
    f.publish("Sign-in error");
    expect(f.data.size).toBe(2);
    f.center.activate("remote-alice");
    expect(f.center.entries()).toEqual([]);
  });
  it("coalesces duplicate presenters, counts later occurrences and bounds active toasts", () => {
    const f = fixture();
    f.center.activate("alice");
    const id = f.publish();
    f.publish();
    expect(f.center.entries()).toHaveLength(1);
    expect(f.center.entries()[0]?.count).toBe(1);
    f.advance();
    expect(f.publish()).toBe(id);
    expect(f.center.entries()[0]?.count).toBe(2);
    for (let i = 0; i < 8; i++) f.publish(`Other ${i}`);
    expect(f.center.toasts()).toHaveLength(3);
    f.center.dismiss(f.center.toasts()[0]!);
    expect(f.center.entries()).toHaveLength(9);
    f.center.readAll();
    expect(f.center.unread()).toBe(0);
  });
  it("records contextual guidance without a second toast and preserves corrupt bytes until explicit clear", () => {
    const f = fixture();
    f.center.activate("alice");
    f.center.publish({ kind: "error", title: "Form", message: "Invalid code", toast: false });
    expect(f.center.entries()).toHaveLength(1);
    expect(f.center.toasts()).toEqual([]);
    const key = [...f.data.keys()][0]!;
    f.data.set(key, "{invalid");
    f.center.activate("alice");
    f.publish();
    expect(f.center.storageError()).not.toBe("");
    expect(f.data.get(key)).toBe("{invalid");
    f.center.clear();
    expect(JSON.parse(f.data.get(key)!).entries).toEqual([]);
    expect(f.center.storageError()).toBe("");
  });
  it("retains current-session messages when storage fails, without a recursive notification", () => {
    const center = createNotifications({
      getItem: () => null,
      setItem: () => {
        throw Error("quota");
      },
    });
    center.activate("alice");
    center.publish({ kind: "info", title: "Done", message: "Saved" });
    expect(center.entries()).toHaveLength(1);
    expect(center.storageError()).not.toBe("");
  });
  it("does not run disposed dismissal callbacks or retain them across account replacement", () => {
    const f = fixture();
    f.center.activate("alice");
    const id = f.publish()!;
    let calls = 0;
    const release = f.center.onDismiss(id, () => calls++);
    release();
    f.center.dismiss(id);
    expect(calls).toBe(0);
    f.center.onDismiss(id, () => calls++);
    f.center.activate("bob");
    f.center.dismiss(id);
    expect(calls).toBe(0);
  });
  it("redacts credentials before saving and bounds diagnostic bodies", () => {
    const f = fixture();
    f.center.activate("alice");
    f.publish("Bearer secret api_key=secret&password=hunter2 https://alice:secret@example.test/");
    expect(JSON.stringify([...f.data.values()])).not.toMatch(/secret|hunter2/);
    expect(notificationText("x".repeat(10000))).toHaveLength(8192);
  });
  it("keeps distinct messages when restarted within the same clock millisecond", () => {
    const f = fixture();
    f.center.activate("alice");
    f.publish("First");
    const resumed = createNotifications(f.storage, () => 1700000000000);
    resumed.activate("alice");
    resumed.publish({ kind: "error", title: "AirPlay", message: "Second" });
    expect(resumed.entries()).toHaveLength(2);
    expect(new Set(resumed.entries().map((row) => row.id)).size).toBe(2);
  });
  it("redacts JSON credentials and quoted multiword values as well as basic authorization", () => {
    expect(
      notificationText(
        '{"access_token":"private-token","password":"two secret words"} Basic c2VjcmV0',
      ),
    ).not.toMatch(/private-token|two secret words|c2VjcmV0/);
  });
  it("does not leave a second global toast for an error already explained in its modal", () => {
    const f = fixture();
    f.center.activate("alice");
    f.publish();
    f.center.publish({
      kind: "error",
      title: "AirPlay",
      message: "Connection refused",
      toast: false,
    });
    expect(f.center.entries()).toHaveLength(1);
    expect(f.center.toasts()).toHaveLength(0);
  });
  it("refuses an old owner's dismissal even when persisted notification IDs collide", () => {
    const f = fixture();
    f.center.activate("alice");
    const old = f.center.identity();
    const id = f.publish()!;
    const other = createNotifications(f.storage, () => 1700000000000);
    other.activate("bob");
    const bobId = other.publish({ kind: "error", title: "AirPlay", message: "Bob's failure" })!;
    expect(bobId).toBe(id);
    f.center.activate("bob");
    f.advance();
    f.center.publish({ kind: "error", title: "AirPlay", message: "Bob's failure" });
    let called = 0;
    f.center.onDismiss(bobId, () => called++);
    f.center.dismiss(id, old);
    expect(f.center.toasts()).toEqual([bobId]);
    expect(called).toBe(0);
  });
  it("refuses retired history actions after replacement with the same account", () => {
    const f = fixture();
    f.center.activate("alice");
    const old = f.center.identity();
    f.publish();
    f.center.activate("alice");
    f.center.readAll(old);
    expect(f.center.unread()).toBe(1);
    f.center.clear(old);
    expect(f.center.entries()).toHaveLength(1);
  });
  it("expires a toast without acknowledging or clearing its source controller's failure", () => {
    const f = fixture();
    f.center.activate("alice");
    const id = f.publish()!;
    let calls = 0;
    f.center.onDismiss(id, () => calls++);
    f.center.dismiss(id, f.center.identity(), false);
    expect(calls).toBe(0);
    expect(f.center.toasts()).toHaveLength(0);
    expect(f.center.entries()).toHaveLength(1);
  });
  it("retired cleanup cannot remove a new account's identical callback for a colliding ID", () => {
    const f = fixture();
    f.center.activate("alice");
    const id = f.publish()!;
    let calls = 0;
    const callback = () => calls++;
    const release = f.center.onDismiss(id, callback);
    const bob = createNotifications(f.storage, () => 1700000000000);
    bob.activate("bob");
    const bobId = bob.publish({ kind: "error", title: "AirPlay", message: "Bob's failure" })!;
    expect(bobId).toBe(id);
    f.center.activate("bob");
    f.center.onDismiss(bobId, callback);
    release();
    f.center.dismiss(bobId);
    expect(calls).toBe(1);
  });
});

it("limits every toast to five readable seconds without restarting on read/unread changes", async () => {
  vi.useFakeTimers();
  let end!: () => void,
    setEntry!: (entry: { id: string; at: number; read: boolean }) => void,
    pause!: (value: boolean) => void;
  let state!: ReturnType<typeof createNotificationLifetime>;
  createRoot((dispose) => {
    end = dispose;
    const [entry, update] = createSignal({ id: "first", at: 1, read: false });
    setEntry = update;
    const [paused, setPaused] = createSignal(false);
    pause = setPaused;
    state = createNotificationLifetime(entry, paused);
  });
  await Promise.resolve();
  vi.advanceTimersByTime(4999);
  expect(state.visible()).toBe(true);
  setEntry({ id: "first", at: 1, read: true });
  vi.advanceTimersByTime(1);
  expect(state.visible()).toBe(false);
  setEntry({ id: "first", at: 2, read: false });
  vi.advanceTimersByTime(2000);
  pause(true);
  vi.advanceTimersByTime(10000);
  expect(state.visible()).toBe(true);
  pause(false);
  vi.advanceTimersByTime(2999);
  expect(state.visible()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(state.visible()).toBe(false);
  setEntry({ id: "next", at: 3, read: false });
  end();
  expect(vi.getTimerCount()).toBe(0);
});
it("adds a detail only when the full message differs from its preview", () => {
  const simple = "Collection enregistrée.";
  expect(notificationPreview(simple)).toBe(simple);
  const exact = "x".repeat(220);
  expect(notificationPreview(exact)).toBe(exact);
  expect(notificationPreview("x".repeat(221))).toBe(exact + "…");
  expect(notificationPreview("Résumé\nDiagnostic technique")).toBe("Résumé");
});

it("reopens a full history of accepted diagnostics after JSON expands escaped text", () => {
  const f = fixture();
  f.center.activate("alice");
  for (let index = 0; index < 50; index++) {
    f.publish(index + "\u0000".repeat(8000));
    f.advance();
  }
  expect(f.center.storageError()).toBe("");
  expect(f.center.entries()).toHaveLength(50);
  const reopened = createNotifications(f.storage);
  reopened.activate("alice");
  expect(reopened.storageError()).toBe("");
  expect(reopened.entries()).toEqual(f.center.entries());
});
