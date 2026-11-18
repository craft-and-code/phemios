import { expect, it, vi } from "vitest";
import { readCollectionKindPage } from "./collection-kind-filter";

it("delegates filtering before pagination to engines that support it", async () => {
  const read = vi.fn().mockResolvedValue({ items: [], total: 0 });
  await readCollectionKindPage(
    "manual",
    { offset: "50", limit: "50" },
    read,
    async () => true,
    () => true,
  );
  expect(read).toHaveBeenCalledExactlyOnceWith({ offset: "50", limit: "50", kind: "manual" });
});

it("includes matching rows from later pages when connected to an older engine", async () => {
  const rows = Array.from({ length: 61 }, (_, i) => ({
    name: String(i),
    kind: i < 60 ? "smart" : "manual",
  }));
  const read = vi.fn(async ({ offset, limit }: Record<string, string>) => ({
    items: rows.slice(Number(offset), Number(offset) + Number(limit)),
    total: rows.length,
    scanned_at: 1,
  }));
  expect(
    await readCollectionKindPage(
      "manual",
      { offset: "0", limit: "50" },
      read,
      async () => false,
      () => true,
    ),
  ).toEqual({ items: [rows[60]], total: 1, offset: 0, limit: 50 });
  expect(read).toHaveBeenCalledTimes(2);
});
