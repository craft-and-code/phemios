import { expect, it } from "vitest";
import { includedSourceBytes, parseTrackSourceFile } from "./album-storage";

it("counts retained physical sources once, including shared images and empty selections", () => {
  const image = { source_file: { id: 7, bytes: 8000 } };
  const file = { source_file: { id: 8, bytes: 2000 } };
  expect(includedSourceBytes([image, image, file])).toBe(10000);
  expect(includedSourceBytes([image])).toBe(8000);
  expect(includedSourceBytes([file])).toBe(2000);
  expect(includedSourceBytes([])).toBe(0);
});

it("keeps missing legacy sizes, conflicting sources and overflowing totals unknown", () => {
  expect(includedSourceBytes([{}])).toBeNull();
  expect(includedSourceBytes([{ source_file: { id: 1, bytes: null } }])).toBeNull();
  expect(
    includedSourceBytes([
      { source_file: { id: 1, bytes: 10 } },
      { source_file: { id: 1, bytes: 11 } },
    ]),
  ).toBeNull();
  expect(
    includedSourceBytes([
      { source_file: { id: 1, bytes: Number.MAX_SAFE_INTEGER } },
      { source_file: { id: 2, bytes: 1 } },
    ]),
  ).toBeNull();
});

it("admits only bounded source identities and exact nonnegative source bytes", () => {
  expect(parseTrackSourceFile(undefined)).toBeUndefined();
  expect(parseTrackSourceFile({ id: 0, bytes: 0 })).toEqual({ id: 0, bytes: 0 });
  expect(parseTrackSourceFile({ id: 7, bytes: null })).toEqual({ id: 7, bytes: null });
  for (const value of [
    null,
    {},
    { id: -1, bytes: 1 },
    { id: 0x100000000, bytes: 1 },
    { id: 1, bytes: -1 },
    { id: 1, bytes: 1.5 },
    { id: 1, bytes: Number.MAX_SAFE_INTEGER + 1 },
  ])
    expect(() => parseTrackSourceFile(value)).toThrow();
});
