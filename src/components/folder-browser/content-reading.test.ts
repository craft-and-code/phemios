import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createFolderContent } from "./content-reading";
import type { FolderContent, FolderEntry, FolderProvider } from "./model";

it("disposes stale image responses and releases the current image once on teardown", async () => {
  const image: FolderEntry = {
    kind: "image",
    name: "cover.png",
    id: "cover",
    parentId: "root",
    rootId: "root",
  };
  const requests: { signal: AbortSignal; reply: (value: FolderContent) => void }[] = [];
  const provider: FolderProvider = {
    list: async () => {
      throw Error("No listing expected for this lifecycle test");
    },
    preview: (_entry, signal) =>
      new Promise((reply) => {
        requests.push({ signal, reply });
      }),
  };
  const [scope, switchScope] = createSignal("first account");
  const { reading, dispose } = createRoot((dispose) => ({
    reading: createFolderContent(
      () => image,
      () => provider,
      scope,
      () => 0,
    ),
    dispose,
  }));
  const newImage: FolderContent = { kind: "image", url: "blob:new", dispose: vi.fn() };
  try {
    const old = requests[0]!;
    switchScope("second account");
    const current = requests[1]!;
    expect(old.signal.aborted).toBe(true);
    expect(current.signal.aborted).toBe(false);
    const oldImage: FolderContent = { kind: "image", url: "blob:old", dispose: vi.fn() };
    current.reply(newImage);
    old.reply(oldImage);
    await Promise.resolve();
    reading.imageError(oldImage);
    expect(oldImage.dispose).toHaveBeenCalledOnce();
    expect(newImage.dispose).not.toHaveBeenCalled();
    expect(reading.content()).toBe(newImage);
    expect(reading.error()).toBe("");
  } finally {
    dispose();
  }
  expect(newImage.dispose).toHaveBeenCalledOnce();
});
