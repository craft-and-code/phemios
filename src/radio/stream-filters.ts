import type { Station } from "./directory";
export type StreamFilters = { format?: string; bitrate?: string };

function format(station: Station) {
  return station.codec.trim().toUpperCase();
}

export function stationsByStream(stations: readonly Station[], filters: StreamFilters) {
  return stations.filter(
    (station) =>
      (!filters.format || format(station) === filters.format) &&
      (!filters.bitrate || String(station.bitrate) === filters.bitrate),
  );
}

export function streamChoices(stations: readonly Station[], field: keyof StreamFilters) {
  const counts = new Map<string, number>();
  for (const station of stations) {
    const key =
      field === "format" ? format(station) : station.bitrate ? String(station.bitrate) : "";
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) =>
    field === "format" ? a.localeCompare(b) : Number(a) - Number(b),
  );
}
