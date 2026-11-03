import { expect, it } from "vitest";
import { calendarMonth, localCalendarDay } from "./calendar";
import { dailyHomeQuote, homeQuotes } from "./quotes";
it("lays out Monday-first civil months, leap days, today and adjacent month cells", () => {
  const nov = calendarMonth(new Date(2026, 10, 3, 23, 30).getTime())!;
  expect(nov.days[0]?.key).toBe("2026-10-26");
  expect(nov.days.filter((d) => !d.outside)).toHaveLength(30);
  expect(nov.days.find((d) => d.today)?.key).toBe("2026-11-03");
  const leap = calendarMonth(new Date(2024, 1, 29, 12).getTime())!;
  expect(leap.days.filter((d) => !d.outside)).toHaveLength(29);
  expect(calendarMonth(new Date(2026, 11, 31, 12).getTime(), 1)?.month.getFullYear()).toBe(2027);
  expect(calendarMonth(NaN)).toBeUndefined();
  expect(calendarMonth(Number.MAX_VALUE)).toBeUndefined();
});
it("keeps a sourced quote stable all day, changing across midnight, DST and year boundaries", () => {
  for (const [year, month, day] of [
    [2026, 2, 28],
    [2026, 9, 24],
    [2026, 11, 31],
  ]) {
    const morning = new Date(year!, month!, day!, 0, 1).getTime();
    const evening = new Date(year!, month!, day!, 23, 59).getTime();
    const tomorrow = new Date(year!, month!, day! + 1, 0, 1).getTime();
    expect(dailyHomeQuote(morning)).toBe(dailyHomeQuote(evening));
    expect(dailyHomeQuote(morning)).not.toBe(dailyHomeQuote(tomorrow));
  }
  expect(new Set(homeQuotes.map((q) => q.text)).size).toBe(homeQuotes.length);
  expect(
    homeQuotes.every(
      (q) => q.author && q.work && new URL(q.source).hostname === "fr.wikisource.org",
    ),
  ).toBe(true);
  expect(dailyHomeQuote(NaN)).toBeUndefined();
});

it("reserves six weeks without moving later widgets when the visible month changes", () => {
  for (let month = 0; month < 12; month++) {
    const calendar = calendarMonth(new Date(2021, month, 12, 12).getTime())!;
    expect(calendar.days).toHaveLength(42);
    expect(new Set(calendar.days.map((day) => day.key)).size).toBe(42);
  }
});

it("keeps the same calendar identity through clock ticks but updates at local midnight", () => {
  const morning = new Date(2026, 10, 3, 0, 0, 0).getTime(),
    evening = new Date(2026, 10, 3, 23, 59, 59).getTime();
  expect(localCalendarDay(morning)).toBe(localCalendarDay(evening));
  expect(localCalendarDay(morning)).not.toBe(localCalendarDay(new Date(2026, 10, 4, 0).getTime()));
});
