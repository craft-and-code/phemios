/** A stable local noon changes only at civil midnight, including daylight-saving days. */
export function localCalendarDay(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime();
}
/** Local civil dates avoid UTC day shifts and DST-length arithmetic. */
export function calendarMonth(now: number, offset = 0) {
  const today = new Date(now);
  if (!Number.isFinite(today.getTime()) || !Number.isSafeInteger(offset) || Math.abs(offset) > 1200)
    return undefined;
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1, 12);
  const leading = (first.getDay() + 6) % 7;
  const length = 42;
  const dateKey = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return {
    month: first,
    days: Array.from({ length }, (_, i) => {
      const date = new Date(first.getFullYear(), first.getMonth(), i - leading + 1, 12);
      return {
        date,
        key: dateKey(date),
        day: date.getDate(),
        outside: date.getMonth() !== first.getMonth(),
        today: dateKey(date) === dateKey(today),
      };
    }),
  };
}
