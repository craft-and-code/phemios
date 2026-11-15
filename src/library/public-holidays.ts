import { createSignal } from "solid-js";
import { t } from "../i18n";
import { readCountryBorders } from "../geography/borders";
import { countryAt } from "../geography/projection";
import { requestWeatherPosition } from "../home/weather-geolocation";
import { publicText } from "../web/public-http";

// Keep the original key so manual selections survive the rename.
const countryKey = "phemios.alarm-holiday-country";
const detectedKey = "phemios.holiday-detected-country";
const [preferenceVersion, changePreference] = createSignal(0);
type Names = readonly [local: string, english: string];
type Calendar = ReadonlyMap<string, Names>;
const calendars = new Map<string, Calendar>();
const pendingCalendars = new Map<string, Promise<Calendar>>();
const countryCode = /^[A-Z]{2}$/;
const unavailable = () => Error(t("Calendrier des jours fériés indisponible pour ce pays."));
const cacheKey = (country: string, year: number, version = 2) =>
  `phemios.alarm-holidays.v${version}:${country}:${year}`;
export const civilDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function readCountry(key: string) {
  preferenceVersion();
  const saved = localStorage.getItem(key);
  return saved && countryCode.test(saved) ? saved : "";
}

export const holidayCountry = () => readCountry(countryKey);

/** The explicit preference and the last successful location lookup take priority. */
export function storedHolidayCountry() {
  try {
    return holidayCountry() || readCountry(detectedKey);
  } catch {
    return "";
  }
}

/** Use a device language tag with an explicit region when location is unavailable. */
export function calendarHolidayCountry() {
  const stored = storedHolidayCountry();
  if (stored) return stored;
  if (typeof navigator === "undefined") return "";
  for (const language of [...(navigator.languages ?? []), navigator.language]) {
    if (!language) continue;
    try {
      const region = new Intl.Locale(language).region;
      if (region && countryCode.test(region)) return region;
    } catch {
      // An invalid language tag does not rule out the next device preference.
    }
  }
  return "";
}

export function saveHolidayCountry(country: string) {
  if (!country) localStorage.removeItem(countryKey);
  else if (countryCode.test(country)) localStorage.setItem(countryKey, country);
  else throw unavailable();
  changePreference((value) => value + 1);
}

/** Resolve a permission-granted location against Phémios' bundled borders on the device. */
export async function detectHolidayCountry(signal?: AbortSignal) {
  const position = await requestWeatherPosition(signal);
  const countries = await readCountryBorders();
  signal?.throwIfAborted();
  const country = countryAt([position.longitude, position.latitude], countries)?.code;
  if (!country || !countryCode.test(country)) throw unavailable();
  try {
    if (readCountry(detectedKey) !== country) {
      localStorage.setItem(detectedKey, country);
      changePreference((value) => value + 1);
    }
  } catch {
    // A lookup can still resolve the current request when storage is unavailable.
  }
  return country;
}

const fixedHolidays = [
  ["01-01", "Jour de l’An", "New Year’s Day"],
  ["05-01", "Fête du Travail", "Labour Day"],
  ["05-08", "Victoire 1945", "Victory in Europe Day"],
  ["07-14", "Fête nationale", "Bastille Day"],
  ["08-15", "Assomption", "Assumption Day"],
  ["11-01", "Toussaint", "All Saints’ Day"],
  ["11-11", "Armistice 1918", "Armistice Day"],
  ["12-25", "Noël", "Christmas Day"],
] as const;
const movableHolidays = [
  [1, "Lundi de Pâques", "Easter Monday"],
  [39, "Ascension", "Ascension Day"],
  [50, "Lundi de Pentecôte", "Whit Monday"],
] as const;

/** National public holidays in metropolitan France, including the three movable dates. */
function frenchHolidays(year: number) {
  // Gregorian computus (Meeus/Jones/Butcher). UTC is used only for calendar-day arithmetic.
  const metonic = year % 19;
  const century = Math.floor(year / 100);
  const remainder = year % 100;
  const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const moon = (19 * metonic + century - Math.floor(century / 4) - correction + 15) % 30;
  const sunday =
    (32 + 2 * (century % 4) + 2 * Math.floor(remainder / 4) - moon - (remainder % 4)) % 7;
  const easter = moon + sunday - 7 * Math.floor((metonic + 11 * moon + 22 * sunday) / 451) + 114;
  const month = Math.floor(easter / 31) - 1,
    date = (easter % 31) + 1;
  const days = new Map<string, Names>(
    fixedHolidays.map(([day, local, english]) => [`${year}-${day}`, [local, english]]),
  );
  for (const [offset, local, english] of movableHolidays) {
    const key = new Date(Date.UTC(year, month, date + offset)).toISOString().slice(0, 10);
    const previous = days.get(key);
    days.set(key, [joinName(previous?.[0], local), joinName(previous?.[1], english)]);
  }
  return days;
}

function cached(country: string, year: number) {
  const key = cacheKey(country, year);
  const held = calendars.get(key);
  if (held) return held;
  if (country === "FR") {
    const dates = frenchHolidays(year);
    calendars.set(key, dates);
    return dates;
  }
  const rows = cachedRows(key);
  if (
    rows?.every(
      (row): row is [string, Names] =>
        Array.isArray(row) &&
        row.length === 2 &&
        validDate(row[0], year) &&
        Array.isArray(row[1]) &&
        row[1].length === 2 &&
        row[1].every(
          (name) => typeof name === "string" && name.length <= 512 && !/\p{Cc}/u.test(name),
        ),
    )
  ) {
    const held = new Map(rows);
    calendars.set(key, held);
    return held;
  }
}

function cachedRows(key: string) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 128 * 1024) return;
    const data: unknown = JSON.parse(raw);
    if (Array.isArray(data) && data.length <= 128) return data as unknown[];
  } catch {
    // The network calendar can replace an unreadable cache.
  }
}

function legacyCalendar(country: string, year: number) {
  const rows = cachedRows(cacheKey(country, year, 1));
  if (rows?.every((date) => validDate(date, year)))
    return new Map<string, Names>(rows.map((date) => [date, ["", ""]]));
}

function validDate(date: unknown, year: number): date is string {
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number(date.slice(0, 4)) !== year
  )
    return false;
  const month = Number(date.slice(5, 7)),
    day = Number(date.slice(8));
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Returns the retained national calendar, querying only the country code and year if necessary. */
export async function loadPublicHolidays(country: string, year: number) {
  if (!countryCode.test(country) || !Number.isInteger(year) || year < 1900 || year > 9999)
    throw unavailable();
  const old = cached(country, year);
  if (old) return old;
  const key = cacheKey(country, year);
  const pending = pendingCalendars.get(key);
  if (pending) return pending;
  const load = fetchPublicHolidays(country, year, key)
    .catch((error) => {
      const legacy = legacyCalendar(country, year);
      if (legacy) return legacy;
      throw error;
    })
    .finally(() => pendingCalendars.delete(key));
  pendingCalendars.set(key, load);
  return load;
}

async function fetchPublicHolidays(country: string, year: number, key: string) {
  try {
    const data: unknown = JSON.parse(
      await publicText(
        `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`,
        undefined,
        128 * 1024,
      ),
    );
    if (!Array.isArray(data) || data.length === 0 || data.length > 128) throw unavailable();
    const dates = new Map<string, Names>();
    for (const row of data) {
      if (
        !row ||
        row.countryCode !== country ||
        !validDate(row.date, year) ||
        typeof row.global !== "boolean" ||
        !Array.isArray(row.types)
      )
        throw unavailable();
      if (row.global && row.types.includes("Public")) {
        const previous = dates.get(row.date);
        const local = holidayName(row.localName) || holidayName(row.name);
        const english = holidayName(row.name) || local;
        dates.set(row.date, [joinName(previous?.[0], local), joinName(previous?.[1], english)]);
      }
    }
    calendars.set(key, dates);
    try {
      localStorage.setItem(key, JSON.stringify([...dates]));
    } catch {
      /* usable in this session */
    }
    return dates;
  } catch {
    throw unavailable();
  }
}

function holidayName(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}]/gu, " ")
        .trim()
        .slice(0, 160)
    : "";
}

function joinName(previous: string | undefined, next: string) {
  if (!previous || !next || previous.split(" · ").includes(next)) return previous || next;
  return `${previous} · ${next}`.slice(0, 512);
}

/** Known dates guide the next displayed occurrence; a missing year is checked at dispatch. */
export function isKnownPublicHoliday(country: string, day: Date) {
  const year = day.getFullYear();
  return (
    Number.isFinite(year) &&
    ((cached(country, year) ?? legacyCalendar(country, year))?.has(civilDateKey(day)) ?? false)
  );
}

export async function isPublicHoliday(country: string, day: Date) {
  return (await loadPublicHolidays(country, day.getFullYear())).has(civilDateKey(day));
}
