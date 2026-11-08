import { expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import {
  parseCredits,
  parseMerges,
  parseDocumentPreview,
  readEditableCredits,
} from "./library-tools";
import { requestAede, getRuntimeInfo } from "../platform/desktop";
const owner = {
  server: "https://catalog.example",
  nativeSession: "1",
  account: { id: "one", username: "operator", role: "admin" },
};
it("refuses a credit response for a different scope or page and preserves reversible exclusions", () => {
  const row = {
    id: "1111111111111111",
    artist: "Name",
    role: "producer",
    source: "manual",
    excluded: true,
    trusted: true,
    attributes: [],
  };
  const page = {
    reference: "recording:test",
    revision: "2222222222222222",
    offset: 200,
    size: 200,
    total: 201,
    items: [row],
  };
  expect(parseCredits(page, "recording:test", 200).items[0]?.excluded).toBe(true);
  expect(parseCredits(page, "recording:test", 200).items[0]?.removable).toBe(false);
  expect(
    parseCredits({ ...page, items: [{ ...row, removable: true }] }, "recording:test", 200).items[0]
      ?.removable,
  ).toBe(true);
  expect(() =>
    parseCredits({ ...page, items: [{ ...row, removable: "yes" }] }, "recording:test", 200),
  ).toThrow();
  expect(() => parseCredits(page, "recording:other", 200)).toThrow();
  expect(() => parseCredits(page, "recording:test", 0)).toThrow();
  expect(() =>
    parseCredits({ ...page, items: [{ ...row, excluded: 1 }] }, "recording:test", 200),
  ).toThrow();
});
it("accepts only typed previews and artist filing decisions", () => {
  expect(parseDocumentPreview(null)).toBeNull();
  expect(
    parseDocumentPreview({
      ticket: 1,
      kind: "backup",
      summary: { accounts: "replace", managed_principal_preserved: true },
    })?.kind,
  ).toBe("backup");
  for (const raw of [
    { ticket: 0, kind: "backup", summary: {} },
    { ticket: 1, kind: "graph", summary: {} },
    { ticket: 1, kind: "rules", summary: { catalog: "raw error" } },
  ])
    expect(() => parseDocumentPreview(raw)).toThrow();
  expect(() => parseMerges({ revision: "x", items: [] })).toThrow();
});
it("retires a credit read after capability negotiation when its owner or target changed", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({ capabilities: ["library_tools_v1"] } as never);
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["library_tools_v1"] });
  await expect(readEditableCredits("recording:test", owner, 0, () => false)).rejects.toThrow();
  expect(requestAede).toHaveBeenCalledTimes(1);
});
