import { createEffect, createMemo, onCleanup, type Accessor } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { fetchWeather, type HomeWeatherLocation } from "./weather";
/** Profile identity and language retire a prepared forecast independently from private music statistics. */
export interface HomeWeatherScope {
  identity: unknown;
  location: HomeWeatherLocation;
  language: string;
}
/** Reuse shared read admission while cancelling the public fetch when its widget/owner disappears. */
export function createHomeWeatherRead(
  scope: Accessor<HomeWeatherScope | false>,
  fetch: typeof fetchWeather = fetchWeather,
) {
  const base = createMemo(scope),
    controllers = new Map<HomeWeatherScope, AbortController>();
  const read = createDiagnosticRead(
    base,
    async (held) => {
      const control = new AbortController();
      controllers.set(held, control);
      try {
        return await fetch(held.location, control.signal);
      } finally {
        if (controllers.get(held) === control) controllers.delete(held);
      }
    },
    { retainOnError: true },
  );
  createEffect(() => {
    const held = base();
    onCleanup(() => {
      if (held) controllers.get(held)?.abort();
    });
  });
  onCleanup(() => {
    for (const control of controllers.values()) control.abort();
    controllers.clear();
  });
  return read;
}
