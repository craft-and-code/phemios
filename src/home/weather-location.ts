import { t } from "../i18n";
/** A chosen city or one-shot system-granted position becomes the retained weather location. */
export interface HomeWeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
}
/** Treat synced preferences and geocoding results as untrusted data, never arbitrary endpoints. */
export function parseHomeWeatherLocation(value: unknown): HomeWeatherLocation {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Localisation météo invalide."));
  const row = value as Record<string, unknown>;
  if (
    typeof row.name !== "string" ||
    !row.name.trim() ||
    row.name.length > 200 ||
    /\p{Cc}/u.test(row.name) ||
    typeof row.latitude !== "number" ||
    !Number.isFinite(row.latitude) ||
    row.latitude < -90 ||
    row.latitude > 90 ||
    typeof row.longitude !== "number" ||
    !Number.isFinite(row.longitude) ||
    row.longitude < -180 ||
    row.longitude > 180
  )
    throw new Error(t("Localisation météo invalide."));
  return { name: row.name.trim(), latitude: row.latitude, longitude: row.longitude };
}
