import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import type { Station } from "./directory";
import { readRadioFavourites } from "./favourites";
export const radioAccountKey = "phemios.radio-favourites";
export const radioListenLaterKey = "phemios.radio-listen-later";
export interface RadioFavouriteOwner {
  source: SourceId;
  session: AccountSession;
}
/** Capture the exact native or Web ticket before reading or writing preferences. */
export function radioFavouriteOwner(
  source: SourceId,
  session: AccountSession | undefined,
): RadioFavouriteOwner | undefined {
  return session ? { source, session } : undefined;
}
function sameOwner(a: RadioFavouriteOwner | undefined, b: RadioFavouriteOwner | undefined) {
  return (
    a === b ||
    !!(
      a &&
      b &&
      a.source === b.source &&
      a.session.server === b.session.server &&
      a.session.account.id === b.session.account.id &&
      a.session.nativeSession === b.session.nativeSession
    )
  );
}
const decode = (value: unknown) =>
  readRadioFavourites({ getItem: () => JSON.stringify(value), setItem: () => {} });

/** Share the same account preference and station validation in Radios and Home. */
export function parseAccountRadioFavourites(value: unknown, key = radioAccountKey): Station[] {
  const response = value as { values?: Record<string, unknown> } | null;
  if (!response?.values || typeof response.values !== "object" || Array.isArray(response.values))
    throw Error(t("Favoris radio illisibles."));
  return Object.hasOwn(response.values, key) ? decode(response.values[key]) : [];
}

/** Current-owner preferences retain only public station metadata; playback never uses this service. */
export function createAccountRadioFavourites(
  owner: () => RadioFavouriteOwner | undefined,
  request: (
    owner: RadioFavouriteOwner,
    method: "GET" | "PATCH",
    body?: unknown,
  ) => Promise<unknown>,
  key = radioAccountKey,
) {
  const [stations, setStations] = createSignal<Station[]>([]),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [loaded, setLoaded] = createSignal(false);
  const identity = createMemo(owner, undefined, { equals: sameOwner });
  let generation = 0;
  createEffect(() => {
    const heldOwner = identity(),
      epoch = ++generation;
    setStations([]);
    setLoaded(false);
    setBusy(false);
    setError("");
    if (!heldOwner) return;
    void (async () => {
      try {
        const rows = parseAccountRadioFavourites(await request(heldOwner, "GET"), key);
        if (epoch === generation) {
          setStations(rows);
          setLoaded(true);
        }
      } catch (failure) {
        if (epoch === generation) setError(String(failure));
      }
    })();
  });
  onCleanup(() => generation++);
  async function publish(rows: Station[]) {
    const heldOwner = identity(),
      epoch = generation;
    if (!heldOwner || heldOwner.session.account.role === "auditor" || !loaded() || busy())
      return false;
    setBusy(true);
    setError("");
    try {
      const value = { version: 1, stations: decode({ version: 1, stations: rows }) };
      if (new TextEncoder().encode(JSON.stringify(value)).length > 8192)
        throw Error(t("La limite de favoris radio du compte est atteinte."));
      await request(heldOwner, "PATCH", { values: { [key]: value } });
      if (epoch === generation && heldOwner === identity()) {
        setStations(value.stations);
        return true;
      }
      return false;
    } catch (failure) {
      if (epoch === generation) setError(String(failure));
      return false;
    } finally {
      if (epoch === generation) setBusy(false);
    }
  }
  return {
    stations,
    error,
    busy,
    loading: () => !!identity() && !loaded() && !error(),
    available: () => !!identity() && loaded(),
    has: (uuid: string) => stations().some((row) => row.uuid === uuid),
    toggle: (row: Station) =>
      publish(
        stations().some((value) => value.uuid === row.uuid)
          ? stations().filter((value) => value.uuid !== row.uuid)
          : [...stations(), row],
      ),
    remove: (uuid: string) => publish(stations().filter((row) => row.uuid !== uuid)),
    clear: () => publish([]),
    importDevice: (rows: Station[]) =>
      publish([
        ...stations(),
        ...rows.filter((row) => !stations().some((value) => value.uuid === row.uuid)),
      ]),
  };
}
