import { afterEach, expect, it, vi } from "vitest";

type TestElement = { tag: string; textContent: string; onclick?: () => void };

function environment() {
  const root = {
    className: "",
    children: [] as TestElement[],
    replaceChildren() {
      this.children = [];
    },
    append(...children: TestElement[]) {
      this.children.push(...children);
    },
  };
  const listeners = new Map<string, unknown>();
  const reload = vi.fn();
  vi.stubGlobal("document", {
    getElementById: () => root,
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
  return { root, listeners, reload };
}

afterEach(() => {
  vi.doUnmock("./main");
  vi.resetModules();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("replaces a failed module import with an error and a working reload action", async () => {
  const { root, listeners, reload } = environment();
  vi.doMock("./main", () => {
    throw new Error("Import failed: <img src=x onerror=alert(1)>");
  });
  await import("./bootstrap");
  await vi.waitFor(() => expect(root.children).toHaveLength(4));
  expect(root.className).toBe("startup-failure");
  expect(root.children[2]?.textContent).toContain("Error:");
  root.children[3]?.onclick?.();
  expect(reload).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(listeners.size).toBe(0));
});

it("leaves a successful application intact and retires startup-only listeners", async () => {
  const { root, listeners } = environment();
  root.children.push({ tag: "main", textContent: "Mounted application" });
  vi.doMock("./main", () => ({}));
  await import("./bootstrap");
  await vi.waitFor(() => expect(listeners.size).toBe(0));
  expect(root.children).toEqual([{ tag: "main", textContent: "Mounted application" }]);
  expect(root.className).toBe("");
});

it("renders early global errors as plain text and keeps the first failure", async () => {
  const { root, listeners } = environment();
  vi.doMock("./main", () => {
    const onError = listeners.get("error") as (event: { error: Error }) => void;
    onError({ error: new Error("<img src=x onerror=alert(1)>") });
    onError({ error: new Error("Later failure") });
    return {};
  });
  await import("./bootstrap");
  await vi.waitFor(() => expect(root.children).toHaveLength(4));
  expect(root.children[2]?.textContent).toContain("<img src=x onerror=alert(1)>");
  expect(root.children[2]?.textContent).not.toContain("Later failure");
  await vi.waitFor(() => expect(listeners.size).toBe(0));
});
