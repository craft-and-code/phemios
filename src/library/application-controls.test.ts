import { expect, it, vi } from "vitest";
import { createRoot } from "solid-js";
import { applicationPage, createApplicationControls } from "./application-controls";
import type { AccountSession } from "./server";
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "one", username: "One", role: "user" },
};
it("refuses expired owners before and after asynchronous controller work", async () => {
  let active = true,
    finish!: () => void;
  let dispose!: () => void;
  const controls = createRoot((cleanup) => {
    dispose = cleanup;
    const controls = createApplicationControls();
    controls.register("navigate", async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { done: true };
    });
    return controls;
  });
  const admission = { owner, source: "local" as const, current: () => active };
  const pending = controls.execute({ type: "navigate", route: "#/home" }, admission);
  active = false;
  finish();
  await expect(pending).rejects.toThrow("changed");
  await expect(controls.execute({ type: "navigate", route: "#/home" }, admission)).rejects.toThrow(
    "changed",
  );
  dispose();
});
it("retiring an older controller cannot unregister its mounted replacement", async () => {
  let first!: () => void, second!: () => void;
  const controls = createApplicationControls();
  const old = vi.fn(),
    fresh = vi.fn(() => ({ view: "new" }));
  createRoot((dispose) => {
    first = dispose;
    controls.register("navigate", old);
  });
  createRoot((dispose) => {
    second = dispose;
    controls.register("navigate", fresh);
  });
  first();
  expect(
    await controls.execute(
      { type: "navigate", route: "#/home" },
      { owner, source: "local", current: () => true },
    ),
  ).toEqual({ view: "new" });
  expect(old).not.toHaveBeenCalled();
  second();
  expect(controls.capabilities()).toEqual([]);
});
it("bounds actual UTF-8 replies and gives the exact continuation without losing long references", () => {
  const rows = Array.from({ length: 40 }, (_, id) => ({
    id,
    reference: `track:${"é".repeat(1500)}${id}`,
  }));
  let offset: number | null = 0;
  const ids: number[] = [];
  while (offset !== null) {
    const page: { items: typeof rows; next_offset: number | null } = applicationPage(rows, offset);
    expect(new TextEncoder().encode(JSON.stringify(page)).length).toBeLessThan(12000);
    ids.push(...page.items.map((row) => row.id));
    offset = page.next_offset;
  }
  expect(ids).toEqual(rows.map((row) => row.id));
  expect(() => applicationPage(rows, -1)).toThrow();
});
