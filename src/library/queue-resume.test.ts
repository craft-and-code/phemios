import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createQueueResume } from "./queue-resume";
import { idlePlayback } from "./playback-state";
import type { AccountSession } from "./server";
import type { PlayableSelection } from "./playback-selection";
const account: AccountSession = {
  server: "http://127.0.0.1:3422",
  account: { id: "one", username: "one", role: "user" },
};
const row: PlayableSelection = {
  reference: "track:one",
  title: "Track",
  album: null,
  artist: "Artist",
  number: 1,
  albumTotal: 1,
};
let values: Map<string, string>;
const cleanups: Array<() => void> = [];
beforeEach(() => {
  vi.useFakeTimers();
  values = new Map();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => {
  for (const dispose of cleanups.splice(0)) dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function setup(initial = account) {
  return createRoot((dispose) => {
    cleanups.push(dispose);
    const [session, setSession] = createSignal<AccountSession | undefined>(initial);
    const [scope, setScope] = createSignal<string | undefined>("view-one");
    const [rows, setRows] = createSignal<readonly PlayableSelection[]>([]);
    const [state, setState] = createSignal({ ...idlePlayback });
    const restore = vi.fn(),
      failure = vi.fn();
    const control = createQueueResume({
      session: (source) => (source === "server" ? session() : undefined),
      scope,
      rows,
      order: () => state().queue,
      state,
      restore: (saved) => {
        restore(saved);
        setRows(saved.rows);
      },
      failure,
    });
    return { control, restore, failure, setSession, setRows, setState, setScope, dispose };
  });
}
it("persists the last consumed position on pagehide and restores metadata without playback", () => {
  const first = setup();
  first.setRows([row]);
  first.setState({
    ...idlePlayback,
    status: "paused",
    reference: row.reference,
    queue: [0],
    total: 1,
    position_ms: 32100,
    duration_ms: 90000,
  });
  window.dispatchEvent(new Event("pagehide"));
  first.dispose();
  const second = setup({ ...account });
  expect(second.restore).toHaveBeenCalledOnce();
  expect(second.restore.mock.calls[0]![0]).toMatchObject({
    positionMs: 32100,
    order: [0],
    index: 0,
    rows: [row],
  });
  expect(second.failure).not.toHaveBeenCalled();
});
it("does not attribute an old queue to a replaced account or policy view", () => {
  const first = setup();
  first.setRows([row]);
  first.setState({ ...idlePlayback, reference: row.reference, queue: [0], total: 1 });
  first.control.flush();
  const before = [...values.keys()];
  first.setSession({ ...account, account: { ...account.account, id: "two" } });
  first.setState({
    ...idlePlayback,
    reference: row.reference,
    queue: [0],
    total: 1,
    position_ms: 900,
  });
  first.control.flush();
  expect([...values.keys()]).toEqual(before);
  first.setScope("view-two");
  first.control.flush();
  expect([...values.keys()]).toEqual(before);
  first.dispose();
  const next = setup({ ...account, account: { ...account.account, id: "two" } });
  expect(next.restore).not.toHaveBeenCalled();
});
it("clears persisted intent explicitly and does not bring the queue back in the same session", () => {
  const first = setup();
  first.setRows([row]);
  first.setState({ ...idlePlayback, reference: row.reference, queue: [0], total: 1 });
  first.control.flush();
  first.control.clear();
  first.setRows([]);
  first.dispose();
  expect(values.size).toBe(0);
  expect(setup({ ...account }).restore).not.toHaveBeenCalled();
});
it("waits for verified policy admission before reading private queue metadata", () => {
  const first = setup();
  first.setRows([row]);
  first.setState({ ...idlePlayback, reference: row.reference, queue: [0], total: 1 });
  first.control.flush();
  first.dispose();
  const current = createRoot((dispose) => {
    cleanups.push(dispose);
    const [scope, setScope] = createSignal<string | undefined>();
    const restore = vi.fn();
    createQueueResume({
      session: (source) => (source === "server" ? account : undefined),
      scope,
      rows: () => [],
      order: () => [],
      state: () => idlePlayback,
      restore,
      failure: vi.fn(),
    });
    expect(restore).not.toHaveBeenCalled();
    return { setScope, restore };
  });
  current.setScope("view-one");
  expect(current.restore).toHaveBeenCalledOnce();
});

it("releases inactive profile snapshots and reloads their persisted intent on return", () => {
  const host = setup();
  host.setRows([row]);
  host.setState({
    ...idlePlayback,
    reference: row.reference,
    queue: [0],
    total: 1,
    position_ms: 1000,
  });
  host.control.flush();
  host.setRows([]);
  host.setScope("view-two");
  values.clear(); // A separate window/profile management action removed the old stored intent.
  const reads = vi.spyOn(localStorage, "getItem");
  reads.mockClear();
  host.setScope("view-one");
  expect(reads).toHaveBeenCalled();
  expect(host.restore).not.toHaveBeenCalled();
});

it.runIf(typeof globalThis.gc === "function")(
  "allows abandoned queue rows to be collected after 100 profile changes",
  async () => {
    vi.useRealTimers();
    const host = setup();
    const references: WeakRef<readonly PlayableSelection[]>[] = [];
    function visit(index: number) {
      host.setScope(`memory-profile-${index}`);
      const rows = [{ ...row, title: `Synthetic ${index}` }];
      references.push(new WeakRef(rows));
      host.setRows(rows);
      host.setState({ ...idlePlayback, reference: row.reference, queue: [0], total: 1 });
      host.control.flush();
      host.setRows([]);
    }
    for (let index = 0; index < 100; index++) visit(index);
    host.setSession(undefined);
    await new Promise<void>((resolve) => setImmediate(resolve));
    globalThis.gc!();
    await new Promise<void>((resolve) => setImmediate(resolve));
    globalThis.gc!();
    expect(references.filter((reference) => reference.deref())).toHaveLength(0);
  },
);
