import { createMemo, createResource } from "solid-js";
import {
  configureConcerts,
  configureTicketmaster,
  isNative,
  searchNearbyConcerts,
} from "../platform/desktop";
import type { HomeWeatherLocation } from "../home/weather-location";
import { errorMessage } from "../library/aede-availability";
import { parseConcertRows, type Concert } from "./directory";

export const concertSources = ["JamBase", "Ticketmaster"] as const;
export type ConcertSource = (typeof concertSources)[number];
const lifetime = 30 * 60 * 1000;
const cache = new Map<string, { at: number; events: Concert[] }>();

/** Share only approximate coordinates, and reuse recently read public windows on Home revisits. */
export function createNearbyConcerts(
  provider: ConcertSource,
  city: () => HomeWeatherLocation | undefined,
) {
  const ticketmaster = provider === "Ticketmaster";
  const [config] = createResource(async () => {
    if (!isNative()) return { ready: false, error: "" };
    try {
      const status = await (ticketmaster ? configureTicketmaster() : configureConcerts());
      return { ready: status.ready, error: "" };
    } catch (failure) {
      return { ready: false, error: errorMessage(failure) };
    }
  });
  const place = createMemo(() => {
    const location = city();
    return config()?.ready && location
      ? [location.latitude.toFixed(2), location.longitude.toFixed(2)].join(",")
      : false;
  });
  const [fetched, { refetch }] = createResource<
    { key: string; events: Concert[]; error: string },
    string
  >(place, async (key, { refetching }) => {
    const token = provider + ":" + key;
    const existing = cache.get(token);
    if (!refetching && existing && Date.now() - existing.at < lifetime)
      return { key, events: existing.events, error: "" };
    const [lat, lng] = key.split(",");
    try {
      const result = await searchNearbyConcerts(
        ticketmaster ? "ticketmaster" : "jambase",
        Number(lat),
        Number(lng),
      );
      const events = parseConcertRows(result, provider)
        .filter((event) => !!event.date)
        .sort(
          (a, b) => a.date!.localeCompare(b.date!) || (a.time ?? "").localeCompare(b.time ?? ""),
        )
        .slice(0, 15);
      cache.delete(token);
      cache.set(token, { at: Date.now(), events });
      if (cache.size > 12) cache.delete(cache.keys().next().value!);
      return { key, events, error: "" };
    } catch (failure) {
      return { key, events: existing?.events ?? [], error: errorMessage(failure) };
    }
  });
  const visible = () => {
    const result = fetched.latest;
    return place() && result?.key === place() ? result : undefined;
  };
  return {
    provider,
    ready: () => config()?.ready ?? false,
    checking: () => config.loading,
    error: () => config()?.error || visible()?.error || "",
    events: () => visible()?.events ?? [],
    loading: () => !!place() && fetched.loading,
    refresh: () => {
      if (place()) void refetch(true);
    },
  };
}
