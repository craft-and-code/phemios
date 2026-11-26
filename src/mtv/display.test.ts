import { createEffect, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createMtvSession } from "./session";
import { createMtvDisplay } from "./display";
import type { createMtvWindow } from "./window";
function fixture() {
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [visible, setVisible] = createSignal(true),
      [target, setTarget] = createSignal<Window>();
    const session = createMtvSession({
      identity: () => "owner",
      allowed: () => true,
      playing: () => false,
      prepare: async () => {},
    });
    // A public-frame acknowledgement is explicit; the display must not mistake it for user Pause.
    createEffect(() => {
      session.displayRevision();
      if (session.paused()) session.observe("paused");
    });
    const popup = {
      target,
      error: () => "",
      open: vi.fn(async () => {
        setTarget({} as Window);
        return true;
      }),
      close: vi.fn(async () => {
        setTarget(undefined);
      }),
    };
    const fail = vi.fn();
    const display = createMtvDisplay({
      visible,
      allowed: () => true,
      session,
      popup: popup as unknown as ReturnType<typeof createMtvWindow>,
      fail,
    });
    return { session, display, popup, fail, setVisible };
  });
  return { ...view, dispose };
}
it("does not detach a retained paused video when leaving MTV", async () => {
  const f = fixture();
  try {
    await f.session.start();
    f.session.pause();
    f.setVisible(false);
    await vi.waitFor(() => expect(f.display.moving()).toBe(false));
    expect(f.popup.open).not.toHaveBeenCalled();
    expect(f.session.active()).toBe(true);
    expect(f.session.paused()).toBe(true);
  } finally {
    f.dispose();
  }
});
it("detaches playing video once without cancelling its own temporary pause, and returns it on user Pause", async () => {
  const f = fixture();
  try {
    await f.session.start();
    f.session.observe("playing");
    f.setVisible(false);
    await vi.waitFor(() => expect(f.popup.target()).toBeDefined());
    await vi.waitFor(() => expect(f.display.moving()).toBe(false));
    expect(f.popup.open).toHaveBeenCalledOnce();
    expect(f.session.paused()).toBe(false);
    f.session.pause();
    await vi.waitFor(() => expect(f.popup.target()).toBeUndefined());
    expect(f.session.active()).toBe(true);
    expect(f.session.paused()).toBe(true);
    expect(f.fail).not.toHaveBeenCalled();
  } finally {
    f.dispose();
  }
});
