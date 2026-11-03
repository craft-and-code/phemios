import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createAlbumTrackVisibility } from "./album-track-visibility-controller";
import type { AccountSession } from "./server";
const owner = (role = "user"): AccountSession => ({
  server: "https://music.example",
  account: { id: "listener", username: "listener", role },
});
const reply = { reference: "track:one", annotation: null };
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
it("reincludes a canonical excluded result with no resident annotation and refreshes after confirmation", async () => {
  let dispose!: () => void;
  const session = owner(),
    request = vi.fn(async () => reply),
    publish = vi.fn(),
    changed = vi.fn();
  const state = createRoot((end) => {
    dispose = end;
    return createAlbumTrackVisibility({
      reference: () => "track:one",
      session: () => session,
      annotation: () => undefined,
      supported: () => true,
      hidden: () => true,
      request,
      publish,
      changed,
    });
  });
  try {
    await settle();
    expect(state.hidden()).toBe(true);
    await state.toggle();
    expect(request).toHaveBeenCalledWith("track:one", session, { album_hidden: false });
    expect(publish).toHaveBeenCalledWith("track:one", null);
    expect(changed).toHaveBeenCalledOnce();
    expect(state.hidden()).toBe(false);
  } finally {
    dispose();
  }
});
it("retains the excluded row and does not refresh after a refused write", async () => {
  let dispose!: () => void;
  const session = owner(),
    publish = vi.fn(),
    changed = vi.fn();
  const state = createRoot((end) => {
    dispose = end;
    return createAlbumTrackVisibility({
      reference: () => "track:one",
      session: () => session,
      annotation: () => undefined,
      supported: () => true,
      hidden: () => true,
      request: async () => {
        throw Error("refused");
      },
      publish,
      changed,
    });
  });
  try {
    await settle();
    await state.toggle();
    expect(state.hidden()).toBe(true);
    expect(state.error()).toBe("refused");
    expect(publish).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(state.disabled()).toBe(false);
  } finally {
    dispose();
  }
});
it("retires a delayed write after an identical account logs in again", async () => {
  let dispose!: () => void, finish!: (v: unknown) => void;
  const publish = vi.fn(),
    changed = vi.fn(),
    request = vi.fn(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
  const host = createRoot((end) => {
    dispose = end;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner());
    const state = createAlbumTrackVisibility({
      reference: () => "track:one",
      session,
      annotation: () => undefined,
      supported: () => true,
      hidden: () => true,
      request,
      publish,
      changed,
    });
    return { state, setSession };
  });
  try {
    await settle();
    const held = host.state.toggle();
    await settle();
    expect(host.state.pending()).toBe(true);
    host.setSession(owner());
    await settle();
    finish(reply);
    await held;
    expect(publish).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(host.state.hidden()).toBe(true);
    expect(host.state.error()).toBe("");
  } finally {
    dispose();
  }
});
it.each([undefined, "auditor"])(
  "keeps controls disabled for a non-writable account (%s)",
  async (role) => {
    let dispose!: () => void;
    const request = vi.fn(),
      session = role ? owner(role) : undefined;
    const state = createRoot((end) => {
      dispose = end;
      return createAlbumTrackVisibility({
        reference: () => "track:one",
        session: () => session,
        annotation: () => undefined,
        supported: () => true,
        hidden: () => true,
        request,
        publish: () => {},
      });
    });
    try {
      await settle();
      expect(state.disabled()).toBe(true);
      await state.toggle();
      expect(request).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  },
);

it("keeps the write semaphore when an external hidden state changes during confirmation", async () => {
  let dispose!: () => void, finish!: (value: unknown) => void;
  const session = owner(),
    request = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const host = createRoot((end) => {
    dispose = end;
    const [hidden, setHidden] = createSignal(true);
    const state = createAlbumTrackVisibility({
      reference: () => "track:one",
      session: () => session,
      annotation: () => undefined,
      supported: () => true,
      hidden,
      request,
      publish: () => {},
    });
    return { state, setHidden };
  });
  try {
    await settle();
    const pending = host.state.toggle();
    await settle();
    host.setHidden(false);
    await settle();
    expect(host.state.pending()).toBe(true);
    expect(host.state.disabled()).toBe(true);
    await host.state.toggle();
    expect(request).toHaveBeenCalledOnce();
    finish(reply);
    await pending;
    expect(host.state.pending()).toBe(false);
  } finally {
    dispose();
  }
});
