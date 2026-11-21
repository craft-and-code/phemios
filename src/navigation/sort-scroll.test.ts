import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSortScrollRetention } from "./sort-scroll";
import { restoreElementPosition } from "./scroll-position";
vi.mock("./scroll-position", () => ({
  navigationViewport: (root: { viewport?: unknown } | null) => root?.viewport ?? root,
  restoreElementPosition: vi.fn(() => vi.fn()),
}));
let frames = new Map<number, FrameRequestCallback>();
beforeEach(() => {
  vi.clearAllMocks();
  frames = new Map();
  let serial = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    frames.set(++serial, fn);
    return serial;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());
function fixture(scoped = false) {
  const viewport = { scrollTop: 630, isConnected: true };
  const root = { viewport, querySelector: () => (scoped ? viewport : null) };
  const listeners = new Map<string, () => void>();
  const control = {
    ownerDocument: {
      addEventListener: (name: string, callback: () => void) => listeners.set(name, callback),
      removeEventListener: (name: string) => listeners.delete(name),
    },
    isConnected: true,
    matches: () => false,
    closest: (selector: string) =>
      selector === "[data-sort-scope]" ? (scoped ? root : null) : root,
  } as unknown as HTMLElement;
  let dispose = () => {};
  const sort = createRoot((done) => {
    dispose = done;
    return createSortScrollRetention();
  });
  const event = (detail: number) => ({ currentTarget: control, detail });
  const flush = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const frame of pending) frame(0);
  };
  return { viewport, control, sort, event, dispose, flush, listeners };
}
it("captures before pointer focus and waits for the sorted DOM to settle", () => {
  const view = fixture();
  view.sort.capture(view.event(1));
  view.viewport.scrollTop = 0;
  view.sort.run(view.event(1), () => {});
  expect(restoreElementPosition).not.toHaveBeenCalled();
  view.flush();
  expect(restoreElementPosition).toHaveBeenCalledWith(
    view.viewport,
    630,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
});
it("uses the current keyboard position rather than an abandoned pointer press", () => {
  const view = fixture();
  view.sort.capture(view.event(1));
  view.viewport.scrollTop = 140;
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenCalledWith(
    view.viewport,
    140,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
});
it("targets an explicitly scoped queue or folder viewport", () => {
  const view = fixture(true);
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenCalledWith(
    view.viewport,
    630,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
});
it("retires earlier frames and observers when the view is disposed or sorted again", () => {
  const view = fixture();
  view.sort.run(view.event(0), () => {});
  view.viewport.scrollTop = 300;
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenCalledTimes(1);
  const cancel = vi.mocked(restoreElementPosition).mock.results[0]!.value;
  view.dispose();
  expect(cancel).toHaveBeenCalledTimes(1);
  const next = fixture();
  next.sort.run(next.event(0), () => {});
  next.dispose();
  next.flush();
  expect(restoreElementPosition).toHaveBeenCalledTimes(1);
});

it("retains the original target across a second inversion during a collapsed loading list", () => {
  const view = fixture();
  view.sort.run(view.event(0), () => {});
  view.flush();
  view.viewport.scrollTop = 0;
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenLastCalledWith(
    view.viewport,
    630,
    expect.any(Function),
    expect.any(Function),
  );
  const finished = vi.mocked(restoreElementPosition).mock.calls.at(-1)![2]!;
  finished();
  view.viewport.scrollTop = 80;
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenLastCalledWith(
    view.viewport,
    80,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
});

it("yields to input outside the viewport before restoration or a source selection", () => {
  const view = fixture();
  view.sort.run(view.event(0), () => {});
  view.listeners.get("pointerdown")!();
  view.flush();
  expect(restoreElementPosition).not.toHaveBeenCalled();
  expect(view.listeners.size).toBe(0);
  view.viewport.scrollTop = 80;
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenCalledWith(
    view.viewport,
    80,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
  expect(view.listeners.size).toBe(0);
});

it("captures Space activation before the pending scroll restorer handles that key", () => {
  const view = fixture();
  view.sort.run(view.event(0), () => {});
  view.flush();
  view.viewport.scrollTop = 0;
  view.sort.capture({ currentTarget: view.control, key: " " });
  vi.mocked(restoreElementPosition).mock.calls.at(-1)![2]!();
  view.sort.run(view.event(0), () => {});
  view.flush();
  expect(restoreElementPosition).toHaveBeenLastCalledWith(
    view.viewport,
    630,
    expect.any(Function),
    expect.any(Function),
  );
  view.dispose();
});
