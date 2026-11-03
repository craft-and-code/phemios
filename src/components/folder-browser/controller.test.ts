import { createRoot, createSignal } from "solid-js";
import { describe, it, expect } from "vitest";
import { createFolderController } from "./controller";
import type { DirectoryRef, FolderPage, FolderProvider } from "./model";
const root = { id: "r", rootId: "r", name: "Root" };
const child = { id: "child", rootId: "r", name: "Child" };
const page = (target: DirectoryRef = root, cursor: string | null = null): FolderPage => ({
  location: { ...target, trail: target.id === "r" ? [root] : [root, target] },
  entries: [],
  revision: "1",
  nextCursor: cursor,
});
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
describe("folder read ownership", () => {
  it("loads once without tracking its own published page", async () => {
    let calls = 0;
    let dispose!: () => void;
    const provider: FolderProvider = {
      list: async () => {
        calls++;
        return page();
      },
    };
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(
        () => provider,
        () => 1,
        () => root,
      );
    });
    await flush();
    expect(calls).toBe(1);
    expect(state.page()?.location.id).toBe("r");
    dispose();
  });
  it("rejects a late old-provider reply after scope replacement", async () => {
    let dispose!: () => void;
    let resolve!: (p: FolderPage) => void;
    let signal: AbortSignal | undefined;
    const slow: FolderProvider = {
      list: (_r, _id, _c, s) => {
        signal = s;
        return new Promise((r) => {
          resolve = r;
        });
      },
    };
    const provider = createSignal(slow),
      scope = createSignal(1);
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(provider[0], scope[0], () => root);
    });
    await flush();
    provider[1]({ list: async () => ({ ...page(), revision: "new" }) });
    scope[1](2);
    await flush();
    resolve(page());
    await flush();
    expect(signal?.aborted).toBe(true);
    expect(state.page()?.revision).toBe("new");
    dispose();
  });
  it("preserves the confirmed folder/history after failure, retries original target", async () => {
    let fail = true,
      dispose!: () => void;
    const provider: FolderProvider = {
      list: async (_r, id) => {
        if (id === "child" && fail) throw Error("offline");
        return page(id === "child" ? child : root);
      },
    };
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(
        () => provider,
        () => 1,
        () => root,
      );
    });
    await flush();
    state.navigate(child);
    await flush();
    expect(state.error()).toBe("offline");
    expect(state.canBack()).toBe(false);
    expect(state.page()?.location.id).toBe("r");
    fail = false;
    state.retry();
    await flush();
    expect(state.page()?.location.id).toBe("child");
    expect(state.canBack()).toBe(true);
    state.back();
    await flush();
    expect(state.page()?.location.id).toBe("r");
    expect(state.canForward()).toBe(true);
    dispose();
  });
  it("cancels even providers ignoring AbortSignal", async () => {
    let resolve!: (p: FolderPage) => void, dispose!: () => void;
    const provider: FolderProvider = {
      list: () =>
        new Promise((r) => {
          resolve = r;
        }),
    };
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(
        () => provider,
        () => 1,
        () => root,
      );
    });
    await flush();
    state.cancel();
    resolve(page());
    await flush();
    expect(state.page()).toBeUndefined();
    expect(state.busy()).toBe(false);
    expect(state.error()).toMatch(/annulé/);
    dispose();
  });
  it("detects cursor cycles but permits a fresh refresh", async () => {
    let dispose!: () => void;
    const provider: FolderProvider = {
      list: async (_r, _id, c) => page(root, c === null ? "a" : c === "a" ? "b" : "a"),
    };
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(
        () => provider,
        () => 1,
        () => root,
      );
    });
    await flush();
    state.more();
    await flush();
    expect(state.page()?.nextCursor).toBe("b");
    state.more();
    await flush();
    expect(state.error()).toMatch(/répétée/);
    state.refresh();
    await flush();
    expect(state.error()).toBe("");
    expect(state.page()?.nextCursor).toBe("a");
    dispose();
  });
  it("ignores a response after owner disposal", async () => {
    let resolve!: (p: FolderPage) => void, dispose!: () => void;
    const provider: FolderProvider = {
      list: () =>
        new Promise((r) => {
          resolve = r;
        }),
    };
    const state = createRoot((d) => {
      dispose = d;
      return createFolderController(
        () => provider,
        () => 1,
        () => root,
      );
    });
    await flush();
    dispose();
    resolve(page());
    await flush();
    expect(state.page()).toBeUndefined();
  });
});

it("selects a denied folder without navigation, loading or losing the confirmed page", async () => {
  let dispose!: () => void,
    calls = 0;
  const provider: FolderProvider = {
    list: async () => {
      calls++;
      return page();
    },
  };
  const state = createRoot((d) => {
    dispose = d;
    return createFolderController(
      () => provider,
      () => 1,
      () => root,
    );
  });
  await flush();
  const denied = { ...child, readable: false };
  state.navigate(denied);
  expect(state.busy()).toBe(false);
  expect(calls).toBe(1);
  expect(state.page()?.location.id).toBe(root.id);
  expect(state.denied()?.id).toBe(child.id);
  state.refresh();
  await flush();
  expect(state.denied()).toBeUndefined();
  dispose();
});
