import { expect, it } from "vitest";
import { readMtvBookmark } from "./bookmark";
it("accepts only a finite position belonging to the current public programme", () => {
  const ids = ["z5rRZdiu1UE"];
  expect(readMtvBookmark({ id: ids[0], position: 42.25, token: "discard" }, ids)).toEqual({
    id: ids[0],
    position: 42.25,
  });
  for (const value of [
    null,
    [],
    { id: ids[0], position: -1 },
    { id: ids[0], position: Infinity },
    { id: ids[0], position: NaN },
    { id: ids[0], position: 604801 },
    { id: ids[0], position: "42" },
    { id: "M7lc1UVf-VE", position: 42 },
    { id: "https://example.org/", position: 42 },
  ])
    expect(readMtvBookmark(value, ids)).toBeUndefined();
});
