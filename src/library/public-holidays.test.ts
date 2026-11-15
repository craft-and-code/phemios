import { afterEach, expect, it, vi } from "vitest";
import {
  holidayCountry,
  loadPublicHolidays,
  calendarHolidayCountry,
  isPublicHoliday,
  detectHolidayCountry,
  saveHolidayCountry,
} from "./public-holidays";
import { requestWeatherPosition } from "../home/weather-geolocation";
import { readCountryBorders } from "../geography/borders";
import { publicText } from "../web/public-http";

vi.mock("../web/public-http", () => ({ publicText: vi.fn() }));
vi.mock("../geography/borders", () => ({ readCountryBorders: vi.fn() }));
vi.mock("../home/weather-geolocation", () => ({ requestWeatherPosition: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

it("keeps the manual country on the device and resolves coordinates against local borders", async () => {
  storage();
  vi.stubGlobal("navigator", { languages: ["fr"], language: "fr" });
  saveHolidayCountry("BE");
  expect(holidayCountry()).toBe("BE");
  expect(calendarHolidayCountry()).toBe("BE");
  expect(requestWeatherPosition).not.toHaveBeenCalled();
  saveHolidayCountry("");
  expect(holidayCountry()).toBe("");
  expect(calendarHolidayCountry()).toBe("");
  vi.mocked(requestWeatherPosition).mockResolvedValue({
    name: "Current position",
    latitude: 50.85,
    longitude: 4.35,
  });
  vi.mocked(readCountryBorders).mockResolvedValue([
    {
      code: "BE",
      name: "Belgium",
      polygons: [
        [
          [
            [4, 50],
            [5, 50],
            [5, 51],
            [4, 51],
            [4, 50],
          ],
        ],
      ],
    },
  ]);
  expect(await detectHolidayCountry()).toBe("BE");
  expect(calendarHolidayCountry()).toBe("BE");
  saveHolidayCountry("FR");
  expect(calendarHolidayCountry()).toBe("FR");
  expect(publicText).not.toHaveBeenCalled();
});

it("caches the chosen country's national public holidays and excludes regional or bank-only dates", async () => {
  storage();
  vi.mocked(publicText).mockResolvedValue(
    JSON.stringify([
      {
        countryCode: "BE",
        date: "2027-07-21",
        global: true,
        types: ["Public"],
        localName: "Fête nationale belge",
        name: "Belgian National Day",
      },
      { countryCode: "BE", date: "2027-07-11", global: false, types: ["Public"] },
      { countryCode: "BE", date: "2027-05-07", global: true, types: ["Bank"] },
    ]),
  );
  await expect(
    Promise.all([
      isPublicHoliday("BE", new Date(2027, 6, 21)),
      isPublicHoliday("BE", new Date(2027, 6, 11)),
    ]),
  ).resolves.toEqual([true, false]);
  await expect(isPublicHoliday("BE", new Date(2027, 4, 7))).resolves.toBe(false);
  expect((await loadPublicHolidays("BE", 2027)).get("2027-07-21")).toEqual([
    "Fête nationale belge",
    "Belgian National Day",
  ]);
  expect(publicText).toHaveBeenCalledExactlyOnceWith(
    "https://date.nager.at/api/v3/PublicHolidays/2027/BE",
    undefined,
    128 * 1024,
  );
});

it("keeps date-only calendars usable offline while named calendars are introduced", async () => {
  const values = storage();
  values.set("phemios.alarm-holidays.v1:CA:2027", '["2027-07-01"]');
  vi.mocked(publicText).mockRejectedValueOnce(Error("offline"));
  await expect(isPublicHoliday("CA", new Date(2027, 6, 1))).resolves.toBe(true);
  expect((await loadPublicHolidays("FR", 2026)).get("2026-11-11")).toEqual([
    "Armistice 1918",
    "Armistice Day",
  ]);
});

it("shows both names when French public holidays fall on the same day", async () => {
  expect((await loadPublicHolidays("FR", 2008)).get("2008-05-01")).toEqual([
    "Fête du Travail · Ascension",
    "Labour Day · Ascension Day",
  ]);
});

it("shows the device region's calendar without geolocation and respects explicit choices", async () => {
  const values = storage();
  vi.stubGlobal("navigator", { languages: ["fr", "fr-Latn-FR"], language: "fr" });
  expect(calendarHolidayCountry()).toBe("FR");
  expect((await loadPublicHolidays(calendarHolidayCountry(), 2026)).get("2026-11-11")?.[0]).toBe(
    "Armistice 1918",
  );
  values.set("phemios.holiday-detected-country", "BE");
  expect(calendarHolidayCountry()).toBe("BE");
  saveHolidayCountry("CA");
  expect(calendarHolidayCountry()).toBe("CA");
});

it("does not infer a country from a language without a region", () => {
  storage();
  vi.stubGlobal("navigator", { languages: ["fr", "en", "es-419"], language: "fr" });
  expect(calendarHolidayCountry()).toBe("");
});
