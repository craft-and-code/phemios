import {
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  untrack,
  type Accessor,
} from "solid-js";
import { t } from "../i18n";
import { requestWeatherPosition } from "./weather-geolocation";
import type { HomeWeatherLocation } from "./weather-location";
/** Request an unconfigured visible widget once after its profile loads, with owner-bound cancellation. */
export function createHomeLocation(options: {
  identity: Accessor<unknown>;
  ready: Accessor<boolean>;
  enabled: Accessor<boolean>;
  location: Accessor<HomeWeatherLocation | undefined>;
  choose: (location: HomeWeatherLocation) => boolean;
  locate?: typeof requestWeatherPosition;
}) {
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let attempted: unknown = Symbol(),
    owner: unknown = Symbol(),
    operation: AbortController | undefined,
    disposed = false;
  function cancel() {
    operation?.abort();
    operation = undefined;
    setPending(false);
  }
  createEffect(() => {
    const next = options.identity();
    if (next !== owner) {
      owner = next;
      cancel();
      setError("");
    }
    if (!options.enabled()) cancel();
  });
  async function locate() {
    if (disposed || !options.enabled() || pending()) return;
    if (!options.ready()) {
      setError(t("Les préférences météo ne sont pas encore disponibles."));
      return;
    }
    const held = options.identity(),
      control = new AbortController();
    operation = control;
    setPending(true);
    setError("");
    try {
      const value = await (options.locate ?? requestWeatherPosition)(control.signal);
      if (
        !disposed &&
        !control.signal.aborted &&
        held === options.identity() &&
        !options.choose(value)
      )
        throw new Error(t("La position n’a pas pu être enregistrée. Réessayez."));
    } catch (failure) {
      if (!disposed && !control.signal.aborted && held === options.identity())
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (operation === control) {
        operation = undefined;
        setPending(false);
      }
    }
  }
  const selectedLocation = createMemo(() => {
    const value = options.location();
    return value ? JSON.stringify(value) : undefined;
  });
  // A settings reload can recreate an identical location object while permission is pending.
  createEffect(
    on(
      selectedLocation,
      () => {
        cancel();
        setError("");
      },
      { defer: true },
    ),
  );
  createEffect(() => {
    const held = options.identity();
    if (options.ready() && options.enabled() && !selectedLocation() && attempted !== held) {
      attempted = held;
      untrack(() => void locate());
    }
  });
  onCleanup(() => {
    disposed = true;
    cancel();
  });
  return { pending, error, locate };
}
