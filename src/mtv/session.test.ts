import { createRoot, createSignal } from "solid-js";
import { it, expect } from "vitest";
import { createMtvSession } from "./session";
it("retires late handoffs, stops on another player, refuses restricted accounts and disposes the frame", async () => {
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
  expect(state.session.active()).toBe(false);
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
