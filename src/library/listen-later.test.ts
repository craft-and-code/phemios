import { createRoot, createSignal } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { createListenLater } from "./listen-later";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
vi.mock("./album-visibility", () => ({ sourceCapabilities: vi.fn() }));
const owner = (role: AccountSession["account"]["role"] = "user"): AccountSession => ({
  server: "https://music.example",
  account: { id: "listener", username: "Listener", role },
});
const reference = "track:@phemios/local/one";
const snapshot = (selected = false, ref = reference) => ({
  version: 1,
  items: selected
    ? [
        {
          reference: ref,
          title: "One",
          available: true,
          added_at: 1,
          completed_tracks: 0,
          track_count: 1,
          progress_limited: false,
        },
      ]
    : [],
  artists: [],
});
const settle = async () => {
  for (let i = 0; i < 24; i++) await Promise.resolve();
};
beforeEach(() => {
  vi.mocked(requestAede).mockReset().mockResolvedValue(snapshot());
  vi.mocked(sourceCapabilities).mockReset().mockResolvedValue(["listen_later_v1"]);
});
it("serializes private writes and refreshes under one captured source/account", async () => {
  const session = owner(),
    failure = vi.fn();
  let dispose!: () => void;
  const [checkpoint, setCheckpoint] = createSignal("0");
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session : undefined),
      checkpoint,
      failure,
    });
  });
  await settle();
  expect(list.state(reference)).toBe(false);
  vi.mocked(requestAede).mockResolvedValueOnce(snapshot(true));
  await list.toggle(reference);
  expect(list.state(reference)).toBe(true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/listen-later",
    {},
    "POST",
    { reference, selected: true },
    "local",
    session,
  );
  vi.mocked(requestAede).mockResolvedValueOnce(snapshot(false));
  setCheckpoint("confirmed-end");
  await settle();
  expect(list.items("local")).toEqual([]);
  expect(failure).not.toHaveBeenCalled();
  dispose();
});
it("retires delayed old-owner reads without clearing a replacement owner's state", async () => {
  let finish!: (value: unknown) => void, dispose!: () => void;
  vi.mocked(requestAede)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(snapshot());
  const [session, setSession] = createSignal<AccountSession | undefined>(owner());
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session() : undefined),
      checkpoint: () => "0",
      failure: vi.fn(),
    });
  });
  await settle();
  setSession(owner());
  await settle();
  expect(list.state(reference)).toBe(false);
  finish(snapshot(true));
  await settle();
  expect(list.state(reference)).toBe(false);
  expect(list.loading("local")).toBe(false);
  setSession(undefined);
  expect(list.items("local")).toEqual([]);
  dispose();
});
it("retains confirmed state after a mutation failure and refuses auditor writes", async () => {
  let dispose!: () => void;
  const failure = vi.fn();
  const [session, setSession] = createSignal(owner());
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session() : undefined),
      checkpoint: () => "0",
      failure,
    });
  });
  await settle();
  vi.mocked(requestAede).mockRejectedValueOnce(Error("Store busy"));
  await list.toggle(reference);
  expect(list.state(reference)).toBe(false);
  expect(failure).toHaveBeenCalledWith("Store busy");
  setSession(owner("auditor"));
  await settle();
  const before = vi.mocked(requestAede).mock.calls.length;
  expect(list.canEdit(reference)).toBe(false);
  await list.toggle(reference);
  expect(requestAede).toHaveBeenCalledTimes(before);
  dispose();
});
it("makes unsupported engines explicit and never dispatches a list mutation", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue([]);
  let dispose!: () => void;
  const session = owner();
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session : undefined),
      checkpoint: () => "0",
      failure: vi.fn(),
    });
  });
  await settle();
  expect(list.state(reference)).toBeUndefined();
  await list.toggle(reference);
  expect(requestAede).not.toHaveBeenCalled();
  dispose();
});

it.each([reference, "release:@phemios/local/album"])(
  "removes %s explicitly and preserves other pending selections",
  async (target) => {
    let dispose!: () => void;
    const session = owner(),
      other = "track:@phemios/local/keep";
    vi.mocked(requestAede).mockResolvedValue({
      ...snapshot(),
      items: [...snapshot(true, target).items, ...snapshot(true, other).items],
    });
    const list = createRoot((cleanup) => {
      dispose = cleanup;
      return createListenLater({
        session: (source) => (source === "local" ? session : undefined),
        checkpoint: () => "0",
        failure: vi.fn(),
      });
    });
    await settle();
    vi.mocked(requestAede).mockResolvedValueOnce(snapshot(true, other));
    await list.remove(target);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/me/v1/listen-later",
      {},
      "POST",
      { reference: target, selected: false },
      "local",
      session,
    );
    expect(list.items("local").map((row) => row.reference)).toEqual([other]);
    expect(list.state(target)).toBe(false);
    dispose();
  },
);
