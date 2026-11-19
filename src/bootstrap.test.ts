import { afterEach, expect, it, vi } from "vitest";

type TestElement = { tag: string; textContent: string; onclick?: () => void };

function environment(reveal?: Animation) {
  const root = {
    className: "",
    inert: true,
    children: [] as TestElement[],
    replaceChildren() {
      this.children = [];
    },
    append(...children: TestElement[]) {
      this.children.push(...children);
    },
  };
  let removed = false;
  const signal = {
    querySelector: () => ({ getAnimations: () => (reveal ? [reveal] : []) }),
    remove: vi.fn(() => {
      removed = true;
    }),
  };
  const listeners = new Map<string, unknown>();
  const reload = vi.fn();
  vi.stubGlobal("document", {
    getElementById: (id: string) =>
      id === "root" ? root : id === "startup-signal" && !removed ? signal : null,
    querySelector: () => null,
    createElement: (tag: string) => ({
      tag,
      textContent: "",
      set innerHTML(_value: string) {
        throw new Error("Startup errors must remain plain text");
      },
    }),
  });
  vi.stubGlobal("window", {
    addEventListener: (name: string, listener: unknown) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  });
  vi.stubGlobal("location", { reload });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return { root, listeners, reload, signal };
}

afterEach(() => {
  vi.doUnmock("./main");
  vi.resetModules();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("replaces a failed module import with an error and a working reload action", async () => {
  const { root, listeners, reload, signal } = environment();
  vi.doMock("./main", () => {
    throw new Error("Import failed: <img src=x onerror=alert(1)>");
  });
  await import("./bootstrap");
  await vi.waitFor(() => expect(root.children).toHaveLength(4));
  expect(root.className).toBe("startup-failure");
  expect(signal.remove).toHaveBeenCalledOnce();
  expect(root.children[2]?.textContent).toContain("Error:");
  root.children[3]?.onclick?.();
  expect(reload).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(listeners.size).toBe(0));
});

it("leaves a successful application intact and retires startup-only listeners", async () => {
  const { root, listeners, signal } = environment();
  root.children.push({ tag: "main", textContent: "Mounted application" });
  vi.doMock("./main", () => ({ startupReady: Promise.resolve() }));
  await import("./bootstrap");
  await vi.waitFor(() => expect(listeners.size).toBe(0));
  expect(root.children).toEqual([{ tag: "main", textContent: "Mounted application" }]);
  expect(root.className).toBe("");
  expect(signal.remove).toHaveBeenCalledOnce();
});

it("renders early global errors as plain text and keeps the first failure", async () => {
  const { root, listeners } = environment();
  vi.doMock("./main", () => {
    const onError = listeners.get("error") as (event: { error: Error }) => void;
    onError({ error: new Error("<img src=x onerror=alert(1)>") });
    onError({ error: new Error("Later failure") });
    return { startupReady: Promise.resolve() };
  });
  await import("./bootstrap");
  await vi.waitFor(() => expect(root.children).toHaveLength(4));
  expect(root.children[2]?.textContent).toContain("<img src=x onerror=alert(1)>");
  expect(root.children[2]?.textContent).not.toContain("Later failure");
  await vi.waitFor(() => expect(listeners.size).toBe(0));
});

it("retains the signal only while the application module is actually pending", async () => {
  const { signal, listeners } = environment();
  let finish: ((value: object) => void) | undefined;
  vi.doMock(
    "./main",
    () =>
      new Promise<object>((resolve) => {
        finish = resolve;
      }),
  );
  await import("./bootstrap");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(signal.remove).not.toHaveBeenCalled();
  finish!({ startupReady: Promise.resolve() });
  await vi.waitFor(() => expect(signal.remove).toHaveBeenCalledOnce());
  expect(listeners.size).toBe(0);
});

it("keeps the mounted interface covered and inert until first-view preparation settles", async () => {
  const { root, signal, listeners } = environment();
  let ready!: () => void;
  const startupReady = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const mounted = vi.fn(() => ({ startupReady }));
  vi.doMock("./main", mounted);

  await import("./bootstrap");
  await vi.waitFor(() => expect(mounted).toHaveBeenCalledOnce());
  expect(signal.remove).not.toHaveBeenCalled();
  expect(root.inert).toBe(true);
  ready();
  await vi.waitFor(() => expect(signal.remove).toHaveBeenCalledOnce());
  expect(root.inert).toBe(false);
  expect(listeners.size).toBe(0);
});

it("keeps the startup logo visible through its entrance when the first view is ready early", async () => {
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const { root, signal, listeners } = environment({ finished } as unknown as Animation);
  const ready = vi.fn(() => Promise.resolve());
  vi.doMock("./main", () => ({
    get startupReady() {
      return ready();
    },
  }));
  await import("./bootstrap");
  await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
  expect(signal.remove).not.toHaveBeenCalled();
  expect(root.inert).toBe(true);
  finish();
  await vi.waitFor(() => expect(listeners.size).toBe(0));
  expect(signal.remove).toHaveBeenCalledOnce();
  expect(root.inert).toBe(false);
});
