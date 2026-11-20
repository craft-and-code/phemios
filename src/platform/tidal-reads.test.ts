import { expect, test, vi } from "vitest";
import { createTidalReads, createTidalEntitlementRead } from "./tidal-reads";
import type { TidalPage } from "../components/TidalAlbums";

test("shares page reads during a minute and keeps the previous response during revalidation", async () => {
  const albums = { kind: "albums" } as const;
  const list = { kind: "playlists" } as const;
  let now = 0;
  let complete!: (page: TidalPage | null) => void;
  const fetch = vi.fn(
    () =>
      new Promise<TidalPage | null>((resolve) => {
        complete = resolve;
      }),
  );
  const reads = createTidalReads(fetch, () => now);

  const pending = reads.read(albums);
  expect(reads.read(albums)).toBe(pending);
  await Promise.resolve();
  now = 900;
  const page = { albums: [], next: "next" };
  complete(page);
  expect(await pending).toBe(page);
  now += 59_999;
  expect(reads.read(albums)).toBe(pending);
  expect(fetch).toHaveBeenCalledTimes(1);

  now += 1;
  const fresh = reads.read(albums);
  expect(fresh).not.toBe(pending);
  expect(reads.cached(albums)).toBe(page);
  await Promise.resolve();
  const finishOldOwner = complete;
  reads.clear();
  const playlist = reads.read(list);
  await Promise.resolve();
  finishOldOwner(page);
  complete(null);
  await Promise.all([fresh, playlist]);
  expect(reads.cached(albums)).toBeUndefined();
  expect(reads.cached(list)).toBeNull();
});

test("failed requests share the minute and each query cursor has its own result", async () => {
  let now = 0;
  const request = { kind: "search", query: "Écho" } as const;
  const fetch = vi.fn(async (_request, cursor?: string) => {
    if (!cursor) throw new Error("Provider temporarily unavailable");
    return { albums: [], next: null };
  });
  const reads = createTidalReads(fetch, () => now);
  const first = reads.read(request);
  await expect(first).rejects.toThrow("Provider temporarily unavailable");
  now = 59_999;
  expect(reads.read({ kind: "search", query: " E\u0301cho " })).toBe(first);
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(reads.read(request, "page-two")).resolves.toEqual({ albums: [], next: null });
  expect(fetch).toHaveBeenCalledTimes(2);
  now = 60_000;
  const retry = reads.read(request);
  expect(retry).not.toBe(first);
  await expect(retry).rejects.toThrow("Provider temporarily unavailable");
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("account rights are checked once per minute and a newly authorized grant is checked immediately", async () => {
  let now = 0;
  const fetch = vi.fn(async () => ({ status: "consentRequired" as const }));
  const rights = createTidalEntitlementRead(fetch, () => now);
  const first = rights.read();
  expect(rights.read()).toBe(first);
  await first;
  now = 59_999;
  expect(rights.read()).toBe(first);
  expect(fetch).toHaveBeenCalledTimes(1);
  rights.clear();
  await rights.read();
  expect(fetch).toHaveBeenCalledTimes(2);
  now += 60_000;
  await rights.read();
  expect(fetch).toHaveBeenCalledTimes(3);
});
