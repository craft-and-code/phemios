import { expect, it } from "vitest";
import {
  validBarcode,
  readMoney,
  moneyValue,
  newPhysicalItem,
  parsePhysicalRecord,
  parsePhysicalPage,
} from "./model";
it("preserves leading zeroes and validates GS1 check digits without numeric coercion", () => {
  expect(validBarcode("036000291452")).toBe(true);
  for (const code of ["036000291453", "123", " 036000291452", "1e12"])
    expect(validBarcode(code)).toBe(false);
});
it("retains unknown amounts and converts decimal currencies to exact minor units", () => {
  expect(readMoney("", "EUR")).toBeNull();
  expect(readMoney("12,50", "EUR")).toEqual({ minor: 1250, currency: "EUR" });
  expect(readMoney("0.10", "USD")).toEqual({ minor: 10, currency: "USD" });
  expect(readMoney("1200", "JPY")).toEqual({ minor: 1200, currency: "JPY" });
  for (const input of ["1.001", "-2", "12e3", "9007199254740992"])
    expect(() => readMoney(input, "EUR")).toThrow();
  expect(moneyValue({ minor: 1250, currency: "EUR" })).toBe("12.50");
});
it("rejects damaged inventory responses rather than rendering partial history", () => {
  const row = {
    owner: "example",
    id: "1".repeat(64),
    revision: 1,
    created_at: 1,
    updated_at: 1,
    item: newPhysicalItem(),
    loans: [],
    photos: [],
  };
  expect(parsePhysicalRecord(row)).toBe(row);
  expect(() =>
    parsePhysicalRecord({ ...row, item: { ...row.item, wear: { ...row.item.wear, edges: 101 } } }),
  ).toThrow();
  expect(() =>
    parsePhysicalRecord({ ...row, photos: [{ id: "../escape", extension: "png" }] }),
  ).toThrow();
  expect(() =>
    parsePhysicalPage({ items: [row], total: -1, statistics: { values: {} } }),
  ).toThrow();
});

it("accepts exact and album-level archive covers while rejecting noncanonical sources", () => {
  const row = {
    owner: "example",
    id: "1".repeat(64),
    revision: 1,
    created_at: 1,
    updated_at: 1,
    item: newPhysicalItem(),
    loans: [],
    photos: [
      {
        id: "2".repeat(64),
        kind: "cover",
        extension: "jpg",
        caption: "Album illustration",
        source: "https://coverartarchive.org/release-group/11111111-1111-4111-8111-111111111111",
      },
    ],
  };
  expect(parsePhysicalRecord(row)).toBe(row);
  for (const source of [
    row.photos[0]!.source + "/extra",
    "https://example.org/release-group/11111111-1111-4111-8111-111111111111",
  ])
    expect(() => parsePhysicalRecord({ ...row, photos: [{ ...row.photos[0], source }] })).toThrow();
});
