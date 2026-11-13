import { expect, it } from "vitest";
import { radioEnterSearch } from "./search";
it("submits station and style fields with Enter but preserves other control keys", () => {
  expect(radioEnterSearch("Enter", "text")).toBe(true);
  expect(radioEnterSearch("Enter", "search")).toBe(true);
  for (const args of [
    ["Enter", "checkbox"],
    ["Enter", "submit"],
    ["ArrowDown", "text"],
  ] as const)
    expect(radioEnterSearch(args[0], args[1])).toBe(false);
});
