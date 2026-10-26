import { afterEach, expect, it, vi } from "vitest";
import { privateDatabaseFixture } from "./private-data.test-fixtures";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});
it("refuses a corrupt null record and leaves it intact instead of creating empty personal data", async () => {
  const disk = privateDatabaseFixture(null);
  vi.stubGlobal("indexedDB", disk.indexedDB);
  const { webPrivateTransaction, emptyWebPrivateData } = await import("./private-data");
  await expect(webPrivateTransaction("owner", new AbortController().signal)).rejects.toThrow();
  await expect(
    webPrivateTransaction("owner", new AbortController().signal, emptyWebPrivateData),
  ).rejects.toThrow();
  expect(disk.values.get("owner")).toBeNull();
  expect(disk.writes()).toBe(0);
});
it("initializes an absent owner without borrowing another owner's record", async () => {
  const disk = privateDatabaseFixture(null);
  vi.stubGlobal("indexedDB", disk.indexedDB);
  const { webPrivateTransaction } = await import("./private-data");
  expect(await webPrivateTransaction("new-owner", new AbortController().signal)).toEqual({
    podcasts: { feeds: [], episodes: [] },
    articles: [],
  });
  expect(disk.values.get("owner")).toBeNull();
  expect(disk.writes()).toBe(0);
});
