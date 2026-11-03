import { expect, it } from "vitest";
import { homeInsertion } from "./insertion";
import type { HomeWidgetId } from "./types";
function grid() {
  const items: HomeWidgetId[] = ["profile", "clock", "weather", "lastAlbum"];
  const boxes = [
    { left: 0, top: 100, width: 200, height: 200 },
    { left: 220, top: 100, width: 200, height: 200 },
    { left: 440, top: 100, width: 200, height: 200 },
    { left: 0, top: 320, width: 640, height: 150 },
  ].map((b) => ({ ...b, right: b.left + b.width, bottom: b.top + b.height }));
  const rows: any[] = [];
  const list: any = {
    getBoundingClientRect: () => ({ left: 0, right: 640, top: 100, bottom: 470, width: 640 }),
    contains: (hit: unknown) => hit === list || rows.includes(hit),
    children: rows,
    closest: () => null,
  };
  items.forEach((id, i) => {
    const row: any = {
      getAttribute: () => id,
      parentElement: list,
      getBoundingClientRect: () => boxes[i],
      closest: () => row,
    };
    rows.push(row);
  });
  return { list: list as HTMLElement, rows: rows as HTMLElement[], items };
}
it("uses vertical gaps for side-by-side widgets and the same exact destination at release", () => {
  const { list, rows, items } = grid();
  const before = homeInsertion(list, items, rows[1]!, 225, 200)!;
  expect(before.before).toBe("clock");
  expect(before.guide).toEqual({ left: 208.5, top: 0, width: 3, height: 200 });
  const after = homeInsertion(list, items, rows[1]!, 415, 200)!;
  expect(after.before).toBe("weather");
  expect(after.guide.left).toBe(428.5);
});
it("marks whole-row insertions horizontally including the tail and full-width widgets", () => {
  const { list, rows, items } = grid();
  expect(homeInsertion(list, items, rows[1]!, 300, 105)?.before).toBe("profile");
  const row = homeInsertion(list, items, rows[1]!, 300, 295)!;
  expect(row.before).toBe("lastAlbum");
  expect(row.guide).toEqual({ left: 0, top: 208.5, width: 640, height: 3 });
  expect(homeInsertion(list, items, rows[3]!, 100, 465)?.before).toBeUndefined();
});
it("resolves empty grid gaps and refuses foreign, stale and outside coordinates", () => {
  const { list, rows, items } = grid();
  expect(homeInsertion(list, items, list, 210, 200)?.before).toBe("clock");
  expect(homeInsertion(list, items, null, 100, 200)).toBeUndefined();
  expect(homeInsertion(list, items, rows[0]!, NaN, 200)).toBeUndefined();
  expect(homeInsertion(list, items, rows[0]!, 100, 90)).toBeUndefined();
  expect(homeInsertion(list, ["profile"], rows[1]!, 300, 200)).toBeUndefined();
});
