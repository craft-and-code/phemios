import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { calendarSources, calendarFeed, getRuntimeInfo, isNative } from "../platform/desktop";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { parseCalendarInWorker } from "./calendar-read";
import type { CalendarEvent } from "./calendar-parse";
export interface CalendarSource {
  id: number;
  name: string;
}
export interface CalendarItem extends CalendarEvent {
  calendar: string;
}
function sources(raw: unknown): CalendarSource[] {
  if (
    !Array.isArray(raw) ||
    raw.length > 8 ||
    raw.some(
      (r) =>
        !r ||
        !Number.isSafeInteger(r.id) ||
        r.id < 1 ||
        typeof r.name !== "string" ||
        r.name.length > 120,
    ) ||
    new Set(raw.map((r) => r.id)).size !== raw.length
  )
    throw Error("Abonnements ICS invalides.");
  return raw;
}
/** Private feeds follow the exact selected login and are read only while this widget is visible. */
export function createHomeCalendar(options: {
  owner: () => AccountSession | undefined;
  source: () => SourceId;
  visible: () => boolean;
}) {
  const [list, setList] = createSignal<CalendarSource[]>([]),
    [events, setEvents] = createSignal<CalendarItem[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [partial, setPartial] = createSignal(false),
    [supported, setSupported] = createSignal(false);
  const visibleState = createMemo(options.visible);
  let generation = 0,
    disposed = false,
    control: AbortController | undefined;
  async function refresh(change?: { id?: number; name?: string; url?: string }) {
    const owner = options.owner(),
      source = options.source(),
      ticket = ++generation;
    control?.abort();
    control = new AbortController();
    const signal = control.signal;
    const current = () =>
      !disposed &&
      ticket === generation &&
      owner === options.owner() &&
      source === options.source() &&
      options.visible();
    if (!owner || !options.visible()) return false;
    if (!isNative()) {
      setError("Les abonnements ICS sont disponibles dans l’application desktop.");
      return false;
    }
    setBusy(true);
    setError("");
    try {
      const caps = await getRuntimeInfo();
      if (!current()) return;
      setSupported(caps.capabilities?.includes("calendar_subscriptions") === true);
      if (!supported()) {
        setError("Mettez à jour Phémios pour relier un calendrier.");
        return false;
      }
      const rows = sources(await calendarSources(source, owner, change));
      if (!current()) return;
      setList(rows);
      setEvents([]);
      setPartial(false);
      const collected: CalendarItem[] = [];
      const failures: string[] = [];
      for (const row of rows) {
        try {
          const text = await calendarFeed(source, owner, row.id);
          if (!current()) return;
          const parsed = await parseCalendarInWorker(text, signal);
          if (!current()) return;
          collected.push(
            ...parsed.events.map((item) => ({
              ...item,
              id: `${row.id}:${item.id}`,
              calendar: row.name,
            })),
          );
          if (parsed.partial) setPartial(true);
        } catch (failure) {
          if (!current()) return false;
          failures.push(
            row.name +
              " : " +
              (failure instanceof Error ? failure.message : "Calendrier inaccessible."),
          );
        }
      }
      if (current()) {
        setEvents(collected.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title)));
        if (failures.length) setError("Calendriers indisponibles : " + failures.join(", "));
      }
      return current();
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      if (current()) setBusy(false);
    }
  }
  createEffect(() => {
    const owner = options.owner(),
      source = options.source(),
      visible = visibleState();
    void source;
    generation++;
    control?.abort();
    setList([]);
    setEvents([]);
    setPartial(false);
    setError("");
    setBusy(false);
    setSupported(false);
    if (!owner) setError("Connectez-vous pour relier vos calendriers.");
    if (owner && visible) {
      void refresh();
      const timer = setInterval(() => void refresh(), 15 * 60 * 1000);
      onCleanup(() => clearInterval(timer));
    }
  });
  onCleanup(() => {
    disposed = true;
    generation++;
    control?.abort();
  });
  return {
    sources: list,
    events,
    busy,
    error,
    partial,
    supported,
    refresh,
    canEdit: () => supported() && options.owner()?.account.role !== "auditor",
    add: (name: string, url: string) => refresh({ name, url }),
    remove: (id: number) => refresh({ id }),
  };
}
