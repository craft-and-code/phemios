import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createMtvWindow } from "./window";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function fixture() {
  vi.useFakeTimers();
  let requested = "";
  const popup = {
    closed: false,
    document: { URL: "about:blank", readyState: "complete" },
    focus: vi.fn(),
    close: vi.fn(() => {
      popup.closed = true;
    }),
  };
  const open = vi.fn((url: string) => {
    requested = url;
    return popup;
  });
  vi.stubGlobal("window", Object.assign(new EventTarget(), { open, setTimeout }));
  const host = {
    prepare: vi.fn(async () => {}),
    close: vi.fn(async (_key: string) => {}),
    focus: vi.fn(async (_key: string) => {}),
  };
  return {
    popup,
    open,
    host,
    ready: () => {
      popup.document.URL = requested;
    },
    key: () => requested.split("phemios-mtv-")[1]!,
  };
}
it("opens the final related document once, focuses it and closes only its owned window on account change", async () => {
  const f = fixture();
  let dispose!: () => void;
  const state = createRoot((cleanup) => {
    dispose = cleanup;
    const [owner, setOwner] = createSignal({});
    return {
      view: createMtvWindow({ identity: owner, onClose: () => {}, host: f.host }),
      setOwner,
    };
  });
  try {
    const pending = state.view.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.open).toHaveBeenCalledOnce();
    expect(state.view.target()).toBeUndefined();
    f.ready();
    await vi.advanceTimersByTimeAsync(25);
    expect(await pending).toBe(true);
    expect(state.view.target()).toBe(f.popup);
    await state.view.open();
    expect(f.open).toHaveBeenCalledOnce();
    expect(f.host.focus).toHaveBeenCalledWith(f.key());
    state.setOwner({});
    expect(state.view.target()).toBeUndefined();
    expect(f.host.close).toHaveBeenCalledWith(f.key());
    expect(f.popup.close).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});
it("stops MTV when its OS window closes", async () => {
  const f = fixture(),
    stopped = vi.fn();
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvWindow({ identity: () => "owner", onClose: stopped, host: f.host });
  });
  try {
    const pending = view.open();
    await vi.advanceTimersByTimeAsync(0);
    f.ready();
    await vi.advanceTimersByTimeAsync(25);
    await pending;
    stopped.mockClear();
    f.popup.closed = true;
    await vi.advanceTimersByTimeAsync(250);
    expect(view.target()).toBeUndefined();
    expect(stopped).toHaveBeenCalledOnce();
    expect(f.host.close).toHaveBeenCalledWith(f.key());
  } finally {
    dispose();
  }
});
it("does not open a late window after its captured owner retires", async () => {
  const f = fixture();
  let release!: () => void, dispose!: () => void;
  f.host.prepare.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvWindow({ identity: () => "owner", onClose: () => {}, host: f.host });
  });
  const pending = view.open();
  await view.close();
  release();
  expect(await pending).toBe(false);
  expect(f.open).not.toHaveBeenCalled();
  dispose();
});

it("returns the video to the main view without retiring its retained session", async () => {
  const f = fixture(),
    stopped = vi.fn();
  let dispose!: () => void;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createMtvWindow({ identity: () => "owner", onClose: stopped, host: f.host });
  });
  try {
    const pending = view.open();
    await vi.advanceTimersByTimeAsync(0);
    f.ready();
    await vi.advanceTimersByTimeAsync(25);
    await pending;
    stopped.mockClear();
    await view.close(true);
    expect(view.target()).toBeUndefined();
    expect(f.popup.close).toHaveBeenCalledOnce();
    expect(stopped).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
