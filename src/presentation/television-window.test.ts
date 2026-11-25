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
