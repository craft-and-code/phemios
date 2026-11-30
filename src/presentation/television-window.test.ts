import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { closeTelevisionView, getRuntimeInfo } from "../platform/desktop";
import { createTelevisionWindow } from "./television-window";
vi.mock("../platform/desktop", () => ({
  closeTelevisionView: vi.fn(async () => {}),
  getRuntimeInfo: vi.fn(),
}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function fixture() {
  vi.useFakeTimers();
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Test",
    version: "1",
    native: true,
    capabilities: ["macos_presentation_independent_v1"],
  });
  let requested = "";
  const popup = {
    closed: false,
    document: { URL: "about:blank", readyState: "complete" },
    close: vi.fn(() => {
      popup.closed = true;
    }),
  };
  const open = vi.fn((url: string) => {
    requested = url;
    return popup;
  });
  vi.stubGlobal("window", { open, setTimeout, clearTimeout });
  return { popup, open, finalDocument: () => ({ URL: requested, readyState: "complete" }) };
}
it("mounts only the final WebKit document and retires its exact native window", async () => {
  const f = fixture();
  await createRoot(async (dispose) => {
    const view = createTelevisionWindow(),
      pending = view.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.open).toHaveBeenCalledOnce();
    expect(view.target()).toBeUndefined();
    f.popup.document = f.finalDocument();
    await vi.advanceTimersByTimeAsync(25);
    expect(view.target()).toBe(f.popup);
    view.ready();
    await pending;
    const id = view.id();
    expect(id).toMatch(/^[a-f0-9]{32}$/);
    await view.close();
    expect(closeTelevisionView).toHaveBeenCalledWith(id);
    expect(f.popup.close).toHaveBeenCalledOnce();
    dispose();
  });
});
it("a delayed capability read cannot open a window after its owner retires", async () => {
  const f = fixture();
  let resolve!: (value: Awaited<ReturnType<typeof getRuntimeInfo>>) => void;
  vi.mocked(getRuntimeInfo).mockImplementationOnce(
    () =>
      new Promise((yes) => {
        resolve = yes;
      }),
  );
  await createRoot(async (dispose) => {
    const view = createTelevisionWindow(),
      pending = view.open();
    await Promise.resolve();
    await Promise.resolve();
    await view.close();
    resolve({
      bridgeVersion: 1,
      name: "Test",
      version: "1",
      native: true,
      capabilities: ["macos_presentation_independent_v1"],
    });
    await expect(pending).rejects.toThrow("fermé");
    expect(f.open).not.toHaveBeenCalled();
    dispose();
  });
});
it("cancels a still-loading document without mounting or retaining it", async () => {
  fixture();
  await createRoot(async (dispose) => {
    const view = createTelevisionWindow(),
      pending = view.open();
    const refused = expect(pending).rejects.toThrow("fermé");
    await vi.advanceTimersByTimeAsync(0);
    const id = view.id();
    await view.close();
    await vi.advanceTimersByTimeAsync(25);
    await refused;
    expect(view.target()).toBeUndefined();
    expect(closeTelevisionView).toHaveBeenCalledWith(id);
    dispose();
  });
});

it.each(["close", "dispose"] as const)(
  "does not open a popup when %s happens before the initial close settles",
  async (action) => {
    const f = fixture();
    await createRoot(async (dispose) => {
      const view = createTelevisionWindow();
      const pending = view.open().then(
        () => undefined,
        (error: unknown) => error,
      );
      try {
        if (action === "close") await view.close();
        else dispose();
        await vi.advanceTimersByTimeAsync(0);
        expect(f.open).not.toHaveBeenCalled();
        expect(await pending).toMatchObject({ message: expect.stringContaining("fermé") });
        expect(view.target()).toBeUndefined();
        expect(view.id()).toBeUndefined();
      } finally {
        await view.close();
        await vi.advanceTimersByTimeAsync(25);
        await pending;
        dispose();
      }
    });
  },
);

it("only the newest concurrent open may create and mount a TV window", async () => {
  const f = fixture();
  await createRoot(async (dispose) => {
    const view = createTelevisionWindow();
    const first = view.open().then(
      () => undefined,
      (error: unknown) => error,
    );
    const second = view.open();
    void second.catch(() => {});
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(f.open).toHaveBeenCalledOnce();
      expect(await first).toMatchObject({ message: expect.stringContaining("fermé") });
      f.popup.document = f.finalDocument();
      await vi.advanceTimersByTimeAsync(25);
      expect(view.target()).toBe(f.popup);
      view.ready();
      await second;
    } finally {
      await view.close();
      await vi.advanceTimersByTimeAsync(25);
      await Promise.allSettled([first, second]);
      dispose();
    }
  });
});

it("cannot reopen after cancellation while a previous native window is still closing", async () => {
  const f = fixture();
  await createRoot(async (dispose) => {
    const view = createTelevisionWindow();
    const initial = view.open();
    await vi.advanceTimersByTimeAsync(0);
    f.popup.document = f.finalDocument();
    await vi.advanceTimersByTimeAsync(25);
    view.ready();
    await initial;
    let release!: () => void;
    vi.mocked(closeTelevisionView).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const pending = view.open().then(
      () => undefined,
      (error: unknown) => error,
    );
    try {
      expect(closeTelevisionView).toHaveBeenCalledOnce();
      await view.close();
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(f.open).toHaveBeenCalledOnce();
      expect(await pending).toMatchObject({ message: expect.stringContaining("fermé") });
      expect(view.target()).toBeUndefined();
      expect(view.id()).toBeUndefined();
    } finally {
      release();
      await view.close();
      await vi.advanceTimersByTimeAsync(25);
      await pending;
      dispose();
    }
  });
});
