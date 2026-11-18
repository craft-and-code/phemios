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
      publication: () => 1,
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
      publication: () => 1,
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
      publication: () => 1,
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
      publication: () => 1,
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
        publication: () => 1,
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

it("reads automatically after catalogue publication and shares an in-flight refresh", async () => {
  const [publication, publish] = createSignal<number>();
  const session = owner(),
    failure = vi.fn();
  let finish!: (value: unknown) => void, dispose!: () => void;
  vi.mocked(requestAede).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session : undefined),
      publication,
      checkpoint: () => "",
      failure,
    });
  });
  try {
    expect(list.waiting("local")).toBe(true);
    await list.refresh("local");
    expect(sourceCapabilities).not.toHaveBeenCalled();
    expect(requestAede).not.toHaveBeenCalled();
    publish(1);
    await settle();
    expect(list.loading("local")).toBe(true);
    const pending = list.refresh("local");
    expect(requestAede).toHaveBeenCalledOnce();
    finish(snapshot(true));
    await pending;
    expect(list.items("local").map((item) => item.reference)).toEqual([reference]);
    expect(list.loading("local")).toBe(false);
    expect(failure).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("recovers a busy private read without requiring Refresh or replaying a write", async () => {
  vi.useFakeTimers();
  const session = owner(),
    failure = vi.fn();
  const busy = Error("Les données ont changé ou sont occupées. Réessayez.");
  vi.mocked(requestAede).mockRejectedValueOnce(busy).mockResolvedValue(snapshot(true));
  let dispose!: () => void;
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? session : undefined),
      publication: () => 7,
      checkpoint: () => "",
      failure,
    });
  });
  try {
    await settle();
    expect(list.loading("local")).toBe(true);
    expect(list.error("local")).toBe("");
    await vi.advanceTimersByTimeAsync(1000);
    expect(list.items("local").map((item) => item.reference)).toEqual([reference]);
    expect(vi.mocked(requestAede).mock.calls.map((args) => args[2])).toEqual(["GET", "GET"]);
    vi.mocked(requestAede).mockRejectedValueOnce(busy);
    await list.remove(reference);
    await vi.advanceTimersByTimeAsync(1000);
    expect(vi.mocked(requestAede).mock.calls.map((args) => args[2])).toEqual([
      "GET",
      "GET",
      "POST",
    ]);
    expect(list.items("local")).toHaveLength(1);
    expect(failure).toHaveBeenCalledOnce();
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("refreshes only the source with a newly confirmed listening checkpoint", async () => {
  const [checkpoint, confirm] = createSignal("");
  const session = owner();
  let dispose!: () => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: () => session,
      publication: () => 1,
      checkpoint: (source) => (source === "local" ? checkpoint() : ""),
      failure: vi.fn(),
    });
  });
  try {
    await settle();
    expect(vi.mocked(requestAede).mock.calls.map((args) => args[4])).toEqual(["local", "server"]);
    confirm("done");
    await settle();
    expect(vi.mocked(requestAede).mock.calls.map((args) => args[4])).toEqual([
      "local",
      "server",
      "local",
    ]);
  } finally {
    dispose();
  }
});

it("clears the active source in a single write and preserves the list on failure", async () => {
  const local = owner();
  const remote = owner();
  const remoteReference = "track:remote";
  const failure = vi.fn();
  vi.mocked(sourceCapabilities).mockResolvedValue(["listen_later_v1", "listen_later_clear_v1"]);
  vi.mocked(requestAede).mockImplementation(async (_path, _query, _method, _body, source) =>
    snapshot(true, source === "local" ? reference : remoteReference),
  );
  let dispose!: () => void;
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? local : remote),
      publication: () => 1,
      checkpoint: () => "",
      failure,
    });
  });
  try {
    await settle();
    expect(list.canClear("local")).toBe(true);
    vi.mocked(requestAede).mockRejectedValueOnce(new Error("Failed to save"));
    expect(await list.clear("local")).toBe(false);
    expect(list.state(reference)).toBe(true);
    expect(list.error("local")).toContain("Failed to save");
    vi.mocked(requestAede).mockResolvedValueOnce(snapshot(false));
    expect(await list.clear("local")).toBe(true);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/me/v1/listen-later",
      {},
      "POST",
      { clear: true },
      "local",
      local,
    );
    expect(list.state(reference)).toBe(false);
    expect(list.state(remoteReference)).toBe(true);
    expect(list.error("local")).toBe("");
  } finally {
    dispose();
  }
});

it("serializes collection cover writes with item writes and publishes their confirmed snapshot", async () => {
  const session = owner();
  const failure = vi.fn();
  const id = "collection-" + "a".repeat(64);
  const revision = "b".repeat(32);
  const album = "release:@phemios/local/grouped-album";
  let finish!: (value: unknown) => void;
  vi.mocked(sourceCapabilities).mockResolvedValue([
    "listen_later_v1",
    "collection_cover_actions_v1",
  ]);
  const { list, dispose } = createRoot((dispose) => ({
    list: createListenLater({
      session: (source) => (source === "local" ? session : undefined),
      publication: () => 1,
      checkpoint: () => "",
      failure,
    }),
    dispose,
  }));
  try {
    await settle();
    vi.mocked(requestAede)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ...snapshot(true),
        items: [...snapshot(true).items, ...snapshot(true, album).items],
      });
    const track = list.toggle(reference);
    await settle();
    const update = { collection_id: id, revision, selected: true };
    expect(await list.setCollection("local", owner(), update)).toBe(false);
    const collection = list.setCollection("local", session, update);
    await settle();
    expect(vi.mocked(requestAede).mock.calls.map((call) => call[2])).toEqual(["GET", "POST"]);
    finish(snapshot(true));
    await track;
    expect(await collection).toBe(true);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/me/v1/listen-later",
      {},
      "POST",
      { collection_id: id, revision, selected: true },
      "local",
      session,
    );
    expect(list.items("local").map((item) => item.reference)).toEqual([reference, album]);
    expect(failure).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("toggles a partial label only when its source supports label bookmarks", async () => {
  const label = "label:@phemios/local/instruments";
  const ownerSession = owner();
  const response = {
    ...snapshot(true),
    labels: [{ reference: label, selected: false, partial: true }],
  };
  vi.mocked(requestAede).mockResolvedValue(response);
  let dispose!: () => void;
  const list = createRoot((cleanup) => {
    dispose = cleanup;
    return createListenLater({
      session: (source) => (source === "local" ? ownerSession : undefined),
      publication: () => 1,
      checkpoint: () => "0",
      failure: vi.fn(),
    });
  });
  await settle();
  expect(list.state(label)).toBeUndefined();
  await list.toggle(label);
  expect(requestAede).toHaveBeenCalledTimes(1);
  vi.mocked(sourceCapabilities).mockResolvedValue(["listen_later_v1", "listen_later_label_v1"]);
  await list.refresh("local");
  expect(list.state(label)).toBe("mixed");
  vi.mocked(requestAede).mockResolvedValueOnce({
    ...response,
    labels: [{ reference: label, selected: true, partial: false }],
  });
  await list.toggle(label);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/listen-later",
    {},
    "POST",
    { reference: label, selected: true },
    "local",
    ownerSession,
  );
  expect(list.state(label)).toBe(true);
  dispose();
});
