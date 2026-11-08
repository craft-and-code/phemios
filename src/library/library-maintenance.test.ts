import { expect, it } from "vitest";
import { parseForgetPreview, type ForgetFilter } from "./library-maintenance";
it("binds destructive previews to their exact provider, pending scope, totals and pagination", () => {
  const filter: ForgetFilter = { kind: "analyses", source: "example", pending: true };
  const raw = {
    version: 1,
    revision: "a".repeat(16),
    filter,
    offset: 0,
    limit: 50,
    total: 1,
    counts: { analysis: 1 },
    providers: ["example"],
    scan_required: false,
    items: [{ source: "example", subject: "/music/one.flac", kind: "analysis" }],
  };
  expect(parseForgetPreview(raw, filter, 0).total).toBe(1);
  expect(() => parseForgetPreview(raw, { ...filter, pending: false }, 0)).toThrow();
  expect(() => parseForgetPreview(raw, { ...filter, source: "other" }, 0)).toThrow();
  expect(() => parseForgetPreview({ ...raw, counts: { analysis: 2 } }, filter, 0)).toThrow();
  expect(() => parseForgetPreview({ ...raw, items: [] }, filter, 0)).toThrow();
  expect(() => parseForgetPreview(raw, filter, 50)).toThrow();
});
