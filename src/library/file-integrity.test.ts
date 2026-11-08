import { expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import { parseIntegrityPage, parseDuplicatePage } from "./file-integrity";
const file = {
  id: "1".repeat(16),
  path: "/music/one.wav",
  title: "One",
  reference: "track:one",
  current: true,
  reference_digest: { sha256: "a".repeat(64), md5: "b".repeat(32), crc32: "c".repeat(8) },
  reference_at: 10,
  last: { at: 10, status: "reference", pcm_status: "not_requested" },
};
const page = {
  version: 1,
  offset: 0,
  limit: 50,
  total: 1,
  library_total: 1,
  counts: { reference: 1 },
  last_run: null,
  items: [file],
};
it("keeps an initial reference distinct from a successful recheck and rejects foreign scopes", () => {
  expect(parseIntegrityPage(page, "server").items[0]?.last?.status).toBe("reference");
  expect(() => parseIntegrityPage({ ...page, counts: { unchanged: 2 } }, "server")).toThrow();
  expect(() => parseIntegrityPage(page, "server", 50)).toThrow();
  expect(() =>
    parseIntegrityPage(
      { ...page, items: [{ ...file, reference: "track:@phemios/local/one" }] },
      "server",
    ),
  ).toThrow();
  expect(() =>
    parseIntegrityPage(
      { ...page, items: [{ ...file, last: { ...file.last, status: "toString" } }] },
      "server",
    ),
  ).toThrow();
  expect(() =>
    parseIntegrityPage(
      {
        ...page,
        last_run: {
          id: 1,
          audio: true,
          done: 2,
          total: 1,
          cancelled: false,
          started_at: 10,
          finished_at: null,
        },
      },
      "server",
    ),
  ).toThrow();
});
it("refuses mismatched duplicate evidence and incomplete group pages", () => {
  const duplicates = {
    version: 1,
    kind: "pcm",
    offset: 0,
    limit: 20,
    total: 1,
    library_total: 2,
    items: [
      { id: "2".repeat(16), kind: "pcm", total: 2, items: [file, { ...file, id: "3".repeat(16) }] },
    ],
  };
  expect(parseDuplicatePage(duplicates, "server", "pcm").items[0]?.total).toBe(2);
  expect(() => parseDuplicatePage(duplicates, "server", "file")).toThrow();
  expect(() =>
    parseDuplicatePage(
      { ...duplicates, items: [{ ...duplicates.items[0], total: 3 }] },
      "server",
      "pcm",
    ),
  ).toThrow();
});
