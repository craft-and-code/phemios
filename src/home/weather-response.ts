import { locale, t } from "../i18n";
import type { HomeWeather } from "../components/home-dashboard/types";
export const weatherForecastDays = 7;
interface WeatherDay {
  date: string;
  minimum: number;
  maximum: number;
  code: number;
}
export interface WeatherMeasurement {
  temperature: number;
  code: number;
  day: boolean;
  forecast: WeatherDay[];
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Réponse météo invalide."));
  return value as Record<string, unknown>;
};
const temperature = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < -150 || value > 150)
    throw new Error(t("Réponse météo invalide."));
  return value;
};
/** WMO categories follow the provider's documented interpretation, without inventing unknown conditions. */
export function weatherCondition(
  code: number,
  day = true,
): { kind: HomeWeather["kind"]; description: string } {
  if (code === 0 || code === 1)
    return {
      kind: day ? "clear" : "night",
      description: day ? t("Ciel dégagé") : t("Nuit dégagée"),
    };
  if (code === 2 || code === 3)
    return {
      kind: "clouds",
      description: code === 2 ? t("Partiellement nuageux") : t("Ciel couvert"),
    };
  if (code === 45 || code === 48) return { kind: "fog", description: t("Brouillard") };
  if ([51, 53, 55, 56, 57].includes(code)) return { kind: "rain", description: t("Bruine") };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code))
    return { kind: "rain", description: t("Pluie") };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { kind: "snow", description: t("Neige") };
  if ([95, 96, 97, 99].includes(code)) return { kind: "storm", description: t("Orage") };
  throw new Error(t("Code météo inconnu."));
}
/** Current and seven daily rows must match their declared Celsius units and bounded calendar values. */
export function parseWeatherMeasurement(value: unknown): WeatherMeasurement {
  const raw = object(value),
    current = object(raw.current),
    units = object(raw.current_units),
    daily = object(raw.daily),
    dailyUnits = object(raw.daily_units);
  if (
    typeof current.time !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(current.time) ||
    units.temperature_2m !== "°C" ||
    dailyUnits.temperature_2m_min !== "°C" ||
    dailyUnits.temperature_2m_max !== "°C" ||
    ![0, 1].includes(current.is_day as number) ||
    typeof current.weather_code !== "number"
  )
    throw new Error(t("Réponse météo invalide."));
  weatherCondition(current.weather_code, current.is_day === 1);
  const columns = [
    daily.time,
    daily.temperature_2m_min,
    daily.temperature_2m_max,
    daily.weather_code,
  ];
  if (columns.some((column) => !Array.isArray(column) || column.length !== weatherForecastDays))
    throw new Error(t("Réponse météo invalide."));
  const forecast: WeatherDay[] = [];
  for (let i = 0; i < weatherForecastDays; i++) {
    const date = (daily.time as unknown[])[i],
      minimum = temperature((daily.temperature_2m_min as unknown[])[i]),
      maximum = temperature((daily.temperature_2m_max as unknown[])[i]),
      code = (daily.weather_code as unknown[])[i];
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      minimum > maximum ||
      typeof code !== "number" ||
      (i === 0 && date !== String(current.time).slice(0, 10)) ||
      (i > 0 && Date.parse(date) - Date.parse(forecast[i - 1]!.date) !== 86400000)
    )
      throw new Error(t("Réponse météo invalide."));
    weatherCondition(code);
    forecast.push({ date, minimum, maximum, code });
  }
  return {
    temperature: temperature(current.temperature_2m),
    code: current.weather_code,
    day: current.is_day === 1,
    forecast,
  };
}
/** Cached measurements are formatted on demand, so changing language never freezes old captions. */
export function presentWeather(value: WeatherMeasurement, name: string): HomeWeather {
  const number = new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }),
    degrees = (n: number) => `${number.format(n)} °C`;
  return {
    location: name,
    temperature: degrees(value.temperature),
    day: value.day,
    ...weatherCondition(value.code, value.day),
    forecast: value.forecast.map((day) => ({
      label: new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(
        new Date(`${day.date}T12:00:00Z`),
      ),
      minimum: degrees(day.minimum),
      maximum: degrees(day.maximum),
      kind: weatherCondition(day.code).kind,
    })),
  };
}
