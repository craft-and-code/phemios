import { locale, t } from "../i18n";
import { publicBytes } from "../web/public-http";
import { parseHomeWeatherLocation, type HomeWeatherLocation } from "./weather-location";
import {
  parseWeatherMeasurement,
  weatherForecastDays,
  presentWeather,
  type WeatherMeasurement,
} from "./weather-response";
import type { HomeWeather } from "../components/home-dashboard/types";
export { parseHomeWeatherLocation, type HomeWeatherLocation } from "./weather-location";
export { requestWeatherPosition } from "./weather-geolocation";
const cache = new Map<string, { at: number; value: WeatherMeasurement }>();
const maximumBytes = 1024 * 1024,
  ttl = 15 * 60 * 1000;
/** Fixed public authorities reuse the shared byte reader: no credentials, referrer or redirects. */
async function request(url: URL, signal?: AbortSignal): Promise<unknown> {
  const deadline = AbortSignal.timeout(10000),
    combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    combined.throwIfAborted();
    const bytes = await publicBytes(url.href, combined, maximumBytes);
    combined.throwIfAborted();
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (failure) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (deadline.aborted) throw new Error(t("Le service météo a mis trop de temps à répondre."));
    if (failure instanceof SyntaxError) throw new Error(t("Réponse météo invalide."));
    throw failure;
  }
}
/** Search runs only after an explicit submission of at least three characters; results are never saved here. */
export async function searchWeatherLocations(
  query: string,
  signal?: AbortSignal,
): Promise<HomeWeatherLocation[]> {
  const name = query.trim();
  if (name.length < 3 || name.length > 120 || /\p{Cc}/u.test(name))
    throw new Error(t("Saisissez au moins trois caractères pour rechercher une ville."));
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({
    name,
    count: "10",
    language: locale(),
    format: "json",
  }).toString();
  const raw = (await request(url, signal)) as { results?: unknown[]; error?: unknown };
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    raw.error ||
    (raw.results !== undefined && (!Array.isArray(raw.results) || raw.results.length > 10))
  )
    throw new Error(t("Réponse de recherche de ville invalide."));
  const seen = new Set<string>(),
    rows: HomeWeatherLocation[] = [];
  for (const value of raw.results ?? []) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error(t("Réponse de recherche de ville invalide."));
    const item = value as Record<string, unknown>;
    if (
      typeof item.name !== "string" ||
      [item.admin1, item.country].some((part) => part !== undefined && typeof part !== "string")
    )
      throw new Error(t("Réponse de recherche de ville invalide."));
    const location = parseHomeWeatherLocation({
      name: [
        ...new Set(
          [item.name, item.admin1, item.country].filter((part) => typeof part === "string" && part),
        ),
      ].join(", "),
      latitude: item.latitude,
      longitude: item.longitude,
    });
    const key = JSON.stringify(location);
    if (!seen.has(key)) {
      seen.add(key);
      rows.push(location);
    }
  }
  return rows;
}
/** Public forecast cache is bounded to 32 coordinates for 15 minutes; the chosen profile name stays host-owned. */
export async function fetchWeather(
  input: HomeWeatherLocation,
  signal?: AbortSignal,
): Promise<HomeWeather> {
  signal?.throwIfAborted();
  const location = parseHomeWeatherLocation(input),
    key = `${location.latitude},${location.longitude}`,
    held = cache.get(key),
    age = held ? Date.now() - held.at : Infinity;
  if (held && age >= 0 && age < ttl) return presentWeather(held.value, location.name);
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,weather_code,is_day",
    daily: "weather_code,temperature_2m_min,temperature_2m_max",
    forecast_days: String(weatherForecastDays),
    temperature_unit: "celsius",
    timezone: "auto",
  }).toString();
  const value = parseWeatherMeasurement(await request(url, signal));
  signal?.throwIfAborted();
  cache.delete(key);
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 32) cache.delete(cache.keys().next().value!);
  return presentWeather(value, location.name);
}
