import { createRoot, createSignal } from "solid-js";
import { it, expect, vi } from "vitest";
import { createMtvSession } from "./session";
it("retires late handoffs, pauses on another player, refuses restricted accounts and disposes the frame", async () => {
  let resolve!: () => void;
  let dispose!: () => void;
  const state = createRoot((stop) => {
    dispose = stop;
    const [identity, setIdentity] = createSignal<unknown>({}),
      [allowed, setAllowed] = createSignal(true),
      [playing, setPlaying] = createSignal(false);
    const session = createMtvSession({
      identity,
      allowed,
      playing,
      prepare: () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    });
    return { session, setIdentity, setAllowed, setPlaying };
  });
  const first = state.session.start();
  state.setIdentity({});
  resolve();
  await first;
  expect(state.session.active()).toBe(false);
  const second = state.session.start();
  resolve();
  await second;
  expect(state.session.active()).toBe(true);
  state.setPlaying(true);
  expect(state.session.active()).toBe(true);
  expect(state.session.paused()).toBe(true);
  state.setAllowed(false);
  await state.session.start();
  expect(state.session.active()).toBe(false);
  state.setAllowed(true);
  state.setPlaying(false);
  const last = state.session.start();
  dispose();
  resolve();
  await last;
  expect(state.session.active()).toBe(false);
});

it("keeps playback mounted when a policy refresh grants the same permission", async () => {
  let dispose!: () => void;
  const state = createRoot((stop) => {
    dispose = stop;
    const [policy, setPolicy] = createSignal({ enabled: false });
    const session = createMtvSession({
      identity: () => "owner",
      allowed: () => !policy().enabled,
      playing: () => false,
      prepare: async () => {},
    });
    return { session, setPolicy };
  });
  try {
    await state.session.start();
    expect(state.session.active()).toBe(true);
    state.setPolicy({ enabled: false });
    expect(state.session.active()).toBe(true);
    state.setPolicy({ enabled: true });
    expect(state.session.active()).toBe(false);
  } finally {
    dispose();
  }
});

it("pauses for another player without discarding the clip and waits for its acknowledgement", async () => {
  vi.useFakeTimers();
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvSession({
      identity: () => "owner",
      allowed: () => true,
      playing: () => false,
      prepare: async () => {},
    });
  });
  try {
    await view.start();
    view.observe("playing");
    let admitted = false;
    const pending = view.pauseForHandoff().then(() => {
      admitted = true;
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(admitted).toBe(false);
    expect(view.active()).toBe(true);
    expect(view.paused()).toBe(true);
    view.observe("paused");
    await vi.advanceTimersByTimeAsync(25);
    await pending;
    expect(admitted).toBe(true);
    await view.start();
    expect(view.active()).toBe(true);
    expect(view.paused()).toBe(false);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("revokes a paused clip on owner replacement and cancels an in-flight restart", async () => {
  let dispose!: () => void, release!: () => void;
  const state = createRoot((cleanup) => {
    dispose = cleanup;
    const [identity, setIdentity] = createSignal({});
    const session = createMtvSession({
      identity,
      allowed: () => true,
      playing: () => false,
      prepare: () =>
        new Promise<void>((done) => {
          release = done;
        }),
    });
    return { session, setIdentity };
  });
  try {
    const first = state.session.start();
    release();
    await first;
    state.session.pause();
    expect(state.session.active()).toBe(true);
    const resume = state.session.start();
    state.setIdentity({});
    release();
    await resume;
    expect(state.session.active()).toBe(false);
  } finally {
    dispose();
  }
});

it("does not hold audio while an MTV frame has not begun playing or buffering", async () => {
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvSession({
      identity: () => "owner",
      allowed: () => true,
      playing: () => false,
      prepare: async () => {},
    });
  });
  try {
    await view.start();
    await view.pauseForHandoff();
    expect(view.active()).toBe(true);
    expect(view.paused()).toBe(true);
  } finally {
    dispose();
  }
});

it("checkpoints a display handoff without losing a later audio pause intent", async () => {
  vi.useFakeTimers();
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvSession({
      identity: () => "owner",
      allowed: () => true,
      playing: () => false,
      prepare: async () => {},
    });
  });
  try {
    await view.start();
    view.observe("playing");
    const first = view.suspendDisplay();
    expect(view.paused()).toBe(true);
    view.captureBookmark({ id: "z5rRZdiu1UE", position: 42.25 });
    view.observe("paused");
    await vi.advanceTimersByTimeAsync(25);
    await first;
    view.restoreDisplay();
    expect(view.paused()).toBe(false);
    expect(view.bookmark()?.position).toBe(42.25);
    view.observe("playing");
    const second = view.suspendDisplay();
    view.pause();
    view.observe("paused");
    await vi.advanceTimersByTimeAsync(25);
    await second;
    view.restoreDisplay();
    expect(view.paused()).toBe(true);
    expect(view.active()).toBe(true);
    view.stop();
    expect(view.bookmark()).toBeUndefined();
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("admits a selected programme before resuming and retires late selections", async () => {
  let dispose!: () => void, release!: () => void;
  const state = createRoot((cleanup) => {
    dispose = cleanup;
    const [identity, setIdentity] = createSignal({});
    const view = createMtvSession({
      identity,
      allowed: () => true,
      playing: () => false,
      prepare: () =>
        new Promise<void>((done) => {
          release = done;
        }),
    });
    return { view, setIdentity };
  });
  try {
    const select = vi.fn();
    const first = state.view.start(select);
    expect(select).not.toHaveBeenCalled();
    release();
    await first;
    expect(select).toHaveBeenCalledOnce();
    const revision = state.view.displayRevision();
    const retry = state.view.start();
    release();
    await retry;
    expect(state.view.displayRevision()).toBeGreaterThan(revision);
    state.view.pause();
    const late = state.view.start(select);
    state.setIdentity({});
    release();
    await late;
    expect(select).toHaveBeenCalledOnce();
    expect(state.view.active()).toBe(false);
  } finally {
    dispose();
  }
});

it("starts once when the first visible visit becomes allowed and does not undo a subsequent user Pause", async () => {
  let dispose!: () => void;
  const prepare = vi.fn(async () => {});
  const f = createRoot((cleanup) => {
    dispose = cleanup;
    const [allowed, setAllowed] = createSignal(false);
    return {
      session: createMtvSession({
        identity: () => "owner",
        allowed,
        playing: () => false,
        prepare,
      }),
      setAllowed,
    };
  });
  try {
    await f.session.visit();
    expect(prepare).not.toHaveBeenCalled();
    f.setAllowed(true);
    await f.session.visit();
    expect(f.session.active()).toBe(true);
    expect(prepare).toHaveBeenCalledOnce();
    f.session.pause();
    await f.session.visit();
    expect(f.session.paused()).toBe(true);
    expect(prepare).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});
