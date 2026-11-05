import { afterEach, expect, it, vi } from "vitest";
import { changeLanguage } from "../i18n";
import {
  fetchWeather,
  searchWeatherLocations,
  requestWeatherPosition,
  parseHomeWeatherLocation,
} from "./weather";
import { parseWeatherMeasurement, weatherCondition, presentWeather } from "./weather-response";
import { weatherFixture } from "./weather-test-fixtures";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  changeLanguage("fr");
});
const response = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
it("uses the exact public forecast endpoint without credentials or redirects and caches raw facts", async () => {
  const fetch = vi.fn(async () => response(weatherFixture()));
  vi.stubGlobal("fetch", fetch);
  const location = { name: "Example city", latitude: 40.1, longitude: 2 };
  const first = await fetchWeather(location);
  expect(first.kind).toBe("clouds");
  expect(first.forecast).toHaveLength(7);
  expect(first.forecast?.[2]?.kind).toBe("storm");
  const [address, options] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
  expect(address.origin).toBe("https://api.open-meteo.com");
  expect(address.searchParams.get("forecast_days")).toBe("7");
  expect(options.credentials).toBe("omit");
  expect(options.redirect).toBe("error");
  expect(options.referrerPolicy).toBe("no-referrer");
  changeLanguage("en");
  const next = await fetchWeather({ ...location, name: "Renamed city" });
  expect(next.location).toBe("Renamed city");
  expect(next.description).toBe("Partly cloudy");
  expect(fetch).toHaveBeenCalledOnce();
});
it("expires the public cache after fifteen minutes and does not cache malformed responses", async () => {
  let now = 1000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const fetch = vi.fn(async () => response(weatherFixture()));
  vi.stubGlobal("fetch", fetch);
  const location = { name: "Expiry", latitude: 40.2, longitude: 2 };
  await fetchWeather(location);
  now += 15 * 60 * 1000;
  await fetchWeather(location);
  expect(fetch).toHaveBeenCalledTimes(2);
  const bad = { ...weatherFixture(), current_units: { temperature_2m: "°F" } };
  fetch.mockResolvedValueOnce(response(bad));
  await expect(fetchWeather({ ...location, latitude: 40.3 })).rejects.toThrow("invalide");
  await fetchWeather({ ...location, latitude: 40.3 });
  expect(fetch).toHaveBeenCalledTimes(4);
});
it("bounds forecast cache memory to thirty-two coordinate entries", async () => {
  const fetch = vi.fn(async () => response(weatherFixture()));
  vi.stubGlobal("fetch", fetch);
  for (let latitude = 0; latitude < 33; latitude++)
    await fetchWeather({ name: "Bounded", latitude, longitude: 100 });
  await fetchWeather({ name: "Evicted", latitude: 0, longitude: 100 });
  expect(fetch).toHaveBeenCalledTimes(34);
});
it("rejects invalid locations and an aborted call before making any public request", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const value of [
    null,
    { name: "", latitude: 1, longitude: 1 },
    { name: "unsafe\nname", latitude: 1, longitude: 1 },
    { name: "Too far", latitude: 91, longitude: 0 },
    { name: "Wrong", latitude: 1, longitude: Infinity },
  ])
    expect(() => parseHomeWeatherLocation(value)).toThrow();
  const stop = new AbortController();
  stop.abort();
  await expect(
    fetchWeather({ name: "Stopped", latitude: 45, longitude: 0 }, stop.signal),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
it("bounds public JSON to one MiB even without a content-length header", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array(1024 * 1024 + 1))),
  );
  await expect(fetchWeather({ name: "Too large", latitude: 40.4, longitude: 2 })).rejects.toThrow(
    "volumineuse",
  );
});
it("caps public service waiting at ten seconds and reports a localized timeout", async () => {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const control = new AbortController();
    setTimeout(() => control.abort(new DOMException("Timeout", "TimeoutError")), ms);
    return control.signal;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: unknown, options: RequestInit) =>
        new Promise((_resolve, reject) =>
          options.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
            once: true,
          }),
        ),
    ),
  );
  const pending = expect(
    fetchWeather({ name: "Timeout", latitude: 40.5, longitude: 2 }),
  ).rejects.toThrow("trop de temps");
  await vi.advanceTimersByTimeAsync(10000);
  await pending;
});
it("searches cities only on explicit valid input and preserves unambiguous location labels", async () => {
  const fetch = vi.fn(async () =>
    response({
      results: [
        { name: "Example", admin1: "Region", country: "Country", latitude: 41, longitude: 3 },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  await expect(searchWeatherLocations("ab")).rejects.toThrow("trois");
  expect(fetch).not.toHaveBeenCalled();
  expect(await searchWeatherLocations("  Example, Country  ")).toEqual([
    { name: "Example, Region, Country", latitude: 41, longitude: 3 },
  ]);
  const [address] = fetch.mock.calls[0] as unknown as [URL];
  expect(address.origin).toBe("https://geocoding-api.open-meteo.com");
  expect(address.searchParams.get("name")).toBe("Example, Country");
});
it("never requests geolocation until called and turns refusal into a city-search fallback", async () => {
  const getCurrentPosition = vi.fn((_ok: unknown, fail: (error: { code: number }) => void) =>
    fail({ code: 1 }),
  );
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
  expect(getCurrentPosition).not.toHaveBeenCalled();
  await expect(requestWeatherPosition()).rejects.toThrow("réglages de localisation");
  expect(getCurrentPosition).toHaveBeenCalledOnce();
});
it("retires a delayed location callback after cancellation", async () => {
  let finish!: (value: { coords: { latitude: number; longitude: number } }) => void;
  vi.stubGlobal("navigator", {
    geolocation: {
      getCurrentPosition: (ok: typeof finish) => {
        finish = ok;
      },
    },
  });
  const stop = new AbortController();
  const pending = requestWeatherPosition(stop.signal);
  stop.abort();
  await expect(pending).rejects.toThrow();
  finish({ coords: { latitude: 42, longitude: 3 } });
});
it("validates weather units, calendar dates and documented WMO codes without guessing values", () => {
  expect(weatherCondition(0, false).kind).toBe("night");
  expect(weatherCondition(97).kind).toBe("storm");
  expect(() => weatherCondition(88)).toThrow();
  const malformed = weatherFixture();
  malformed.daily.time[1] = "2026-02-30";
  expect(() => parseWeatherMeasurement(malformed)).toThrow();
  const wrong = weatherFixture();
  wrong.daily.temperature_2m_min[0] = 50;
  expect(() => parseWeatherMeasurement(wrong)).toThrow();
});

it("bounds an unanswered browser location request independently of platform timeout handling", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: () => {} } });
  const pending = expect(requestWeatherPosition()).rejects.toThrow("a expiré");
  await vi.advanceTimersByTimeAsync(10000);
  await pending;
});

it("refuses gaps in the three-day forecast or a forecast detached from the provider's current civil day", () => {
  const gaps = weatherFixture();
  gaps.daily.time[1] = "2026-11-05";
  expect(() => parseWeatherMeasurement(gaps)).toThrow();
  const shifted = weatherFixture();
  shifted.current.time = "2026-11-02T14:00";
  expect(() => parseWeatherMeasurement(shifted)).toThrow();
});

it("explains an insecure location context without requesting a position", async () => {
  vi.stubGlobal("isSecureContext", false);
  const getCurrentPosition = vi.fn();
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
  await expect(requestWeatherPosition()).rejects.toThrow("contexte sécurisé");
  expect(getCurrentPosition).not.toHaveBeenCalled();
});

it("preserves the provider night flag for cloudy conditions without replacing the clouds", () => {
  const raw = weatherFixture();
  raw.current.is_day = 0;
  const measurement = parseWeatherMeasurement(raw);
  expect(presentWeather(measurement, "Example city")).toMatchObject({ day: false, kind: "clouds" });
});
