import { batch, createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createCatalogueScroll, joinCatalogueRows } from "./catalogue-scroll";

it("retains admitted rows during a load and refuses to mix pages from different catalogues", () => {
  const a = { reference: "label:a" },
    b = { reference: "label:b" };
  const first = {};
  const [scope, setScope] = createSignal(first);
  const [offset, setOffset] = createSignal(0);
  const [page, setPage] = createSignal<readonly { reference: string }[] | undefined>([a]);
  const held = createRoot((dispose) => ({
    dispose,
    list: createCatalogueScroll(scope, offset, page, joinCatalogueRows),
  }));
  try {
    expect(held.list.current()).toEqual([a]);
    batch(() => {
      setOffset(50);
      setPage(undefined);
    });
    expect(held.list.current()).toEqual([a]);
    setPage([a, b]);
    expect(held.list.error()).not.toBe("");
    expect(held.list.current()).toEqual([a]);
    batch(() => {
      setScope({});
      setOffset(0);
      setPage(undefined);
    });
    expect(held.list.current()).toBeUndefined();
    expect(held.list.error()).toBe("");
    setPage([b]);
    expect(held.list.current()).toEqual([b]);
  } finally {
    held.dispose();
  }
});
