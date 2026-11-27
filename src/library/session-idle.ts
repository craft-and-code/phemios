import { t } from "../i18n";
import { sessionIdleMinutes } from "./session-idle-options";
import { managedLocalAccount } from "./account-list";
import { createEffect, createMemo, createSignal, onCleanup, on, untrack } from "solid-js";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
export const sessionIdleKey = "phemios.session-idle.v1";
/** Device-wide inactivity policy; background reads never count as human activity. */
export function createSessionIdle(options: {
  sessions: () => readonly { source: SourceId; owner: AccountSession }[];
  playing: () => boolean;
  disconnect: (source: SourceId, owner: AccountSession) => Promise<void>;
  keepAlive: (source: SourceId, owner: AccountSession) => Promise<unknown>;
  storage?: Pick<Storage, "getItem" | "setItem">;
  now?: () => number;
  events?: EventTarget;
}) {
  const storage = options.storage ?? localStorage,
    now = options.now ?? (() => performance.now());
  const [minutes, setMinutes] = createSignal(30),
    [error, setError] = createSignal(""),
    [connectionError, setConnectionError] = createSignal("");
  let last = now(),
    checked = last,
    disposed = false,
    pending = false;
  const activity = () => {
    last = now();
  };
  const valid = (value: unknown): value is number =>
    typeof value === "number" && sessionIdleMinutes.some((n) => n === value);
  try {
    const raw = storage.getItem(sessionIdleKey),
      value: unknown = raw === null ? 30 : JSON.parse(raw);
    if (!valid(value)) throw Error(t("Délai de déconnexion automatique invalide."));
    setMinutes(value);
  } catch (failure) {
    setError(String(failure));
  }
  const playingNow = createMemo(options.playing);
  createEffect(
    on(options.sessions, () => {
      activity();
      setConnectionError("");
    }),
  );
  createEffect(() => {
    playingNow();
    activity();
  });
  const current = (source: SourceId, owner: AccountSession) =>
    !disposed && options.sessions().some((row) => row.source === source && row.owner === owner);
  async function tick() {
    if (disposed || pending) return;
    const rows = untrack(options.sessions),
      playing = untrack(options.playing),
      elapsed = now() - last;
    if (playing) activity();
    if (!rows.length) return;
    // Generated local credentials have no user-entered password to unlock with.
    // Keep their lease alive; named accounts retain the configured idle deadline.
    const interactive = rows.filter((row) => !managedLocalAccount(row.owner.account, row.source));
    const expired =
      interactive.length > 0 && !playing && minutes() > 0 && elapsed >= minutes() * 60000;
    if (!expired && now() - checked < 60000) return;
    if (!expired) checked = now();
    pending = true;
    let requested: (typeof rows)[number] | undefined;
    const failures: { row: (typeof rows)[number]; message: string }[] = [];
    try {
      // One unavailable authority must not prevent the other session's lease or logout.
      for (const row of expired ? interactive : rows) {
        if (!current(row.source, row.owner)) continue;
        requested = row;
        try {
          if (expired) await options.disconnect(row.source, row.owner);
          else await options.keepAlive(row.source, row.owner);
        } catch (failure) {
          failures.push({ row, message: String(failure) });
        }
      }
      if (expired) activity();
      const messages = failures
        .filter(({ row }) => current(row.source, row.owner))
        .map(({ message }) => message);
      if (messages.length) setConnectionError([...new Set(messages)].join(" · "));
      else if (requested && current(requested.source, requested.owner)) setConnectionError("");
    } finally {
      pending = false;
    }
  }

  const eventsTarget = options.events ?? window;
  const timer = setInterval(() => void tick(), 1000);
  const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  for (const name of events) eventsTarget.addEventListener(name, activity, { passive: true });
  onCleanup(() => {
    disposed = true;
    clearInterval(timer);
    for (const name of events) eventsTarget.removeEventListener(name, activity);
  });
  return {
    minutes,
    error: () => error() || connectionError(),
    activity,
    setMinutes(value: number) {
      if (!valid(value)) throw Error(t("Délai de déconnexion automatique invalide."));
      try {
        storage.setItem(sessionIdleKey, JSON.stringify(value));
        setMinutes(value);
        activity();
        setError("");
      } catch (failure) {
        setError(String(failure));
      }
    },
  };
}
