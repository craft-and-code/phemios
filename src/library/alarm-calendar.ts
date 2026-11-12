import { isKnownPublicHoliday, loadPublicHolidays } from "./public-holidays";
import { t } from "../i18n";
/** Local civil schedule, independent of the offsets on either side of a clock change. */
export interface WeeklyAlarm {
  weekdays: number[];
  time: string;
  skipHolidays: boolean;
  country?: string;
}

/** Choose the next local occurrence, skipping holidays and nonexistent DST wall-clock times. */
export function nextWeeklyAlarm(rule: WeeklyAlarm, after: number): number {
  const [hour, minute] = rule.time.split(":").map(Number) as [number, number];
  const day = new Date(after);
  day.setHours(12, 0, 0, 0);
  for (let index = 0; index < 366; index++, day.setDate(day.getDate() + 1)) {
    if (
      !rule.weekdays.includes(day.getDay()) ||
      (rule.skipHolidays && rule.country && isKnownPublicHoliday(rule.country, day))
    )
      continue;
    const candidate = new Date(day);
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getHours() === hour && candidate.getMinutes() === minute && +candidate > after)
      return +candidate;
  }
  throw Error(t("Aucune prochaine occurrence valide."));
}

export async function prepareAlarmCalendar(rule: WeeklyAlarm, after: number) {
  if (!rule.skipHolidays || !rule.country || rule.country === "FR") return;
  const year = new Date(after).getFullYear();
  await loadPublicHolidays(rule.country, year);
  const nextYear = new Date(nextWeeklyAlarm(rule, after)).getFullYear();
  if (nextYear !== year) await loadPublicHolidays(rule.country, nextYear);
}
