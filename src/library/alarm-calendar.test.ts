import { expect, it } from "vitest";
import { nextWeeklyAlarm } from "./alarm-calendar";
import { isKnownPublicHoliday } from "./public-holidays";

it("recognizes France's fixed and movable national public holidays", () => {
  for (const [month, day] of [
    [0, 1],
    [3, 6],
    [4, 1],
    [4, 8],
    [4, 14],
    [4, 25],
    [6, 14],
    [7, 15],
    [10, 1],
    [10, 11],
    [11, 25],
  ] as const)
    expect(isKnownPublicHoliday("FR", new Date(2026, month, day))).toBe(true);
  expect(isKnownPublicHoliday("FR", new Date(2026, 3, 3))).toBe(false);
  expect(isKnownPublicHoliday("FR", new Date(2027, 2, 29))).toBe(true);
});

it("keeps the selected wall time and skips a public holiday rather than playing it late", () => {
  const rule = { weekdays: [5], time: "07:30", skipHolidays: true, country: "FR" };
  expect(nextWeeklyAlarm(rule, +new Date(2026, 3, 30))).toBe(+new Date(2026, 4, 15, 7, 30));
  expect(nextWeeklyAlarm({ ...rule, skipHolidays: false }, +new Date(2026, 3, 30))).toBe(
    +new Date(2026, 4, 1, 7, 30),
  );
});
