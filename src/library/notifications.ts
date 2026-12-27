import { createFeedback } from "./feedback";
import { createConfirmationToasts } from "./notification-preference";
import { batch, createSignal, createMemo, createEffect } from "solid-js";
import { t } from "../i18n";

export type NotificationKind = "error" | "info" | "success";
export interface NotificationEntry {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  at: number;
  count: number;
  read: boolean;
}
export interface NotificationInput {
  kind: NotificationKind;
  title: string;
  message: string;
  toast?: boolean;
}
const prefix = "phemios.messages.v1:";
export const notificationLimit = 50;

/** Bound retained diagnostics and redact credentials before either display or persistence. */
export function notificationText(value: string): string {
  return value
    .slice(0, 8192)
    .replace(/\b(?:Bearer|Basic)\s+[^\s,;]+/gi, "Bearer […]")
    .replace(
      /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|authorization|client_secret|jeton|mot de passe|token|secret)["']?\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s&;,]+)/gi,
      "$1[…]",
    )
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1[…]@")
    .trim();
}

function parse(raw: string, owner: string): readonly NotificationEntry[] {
  // JSON can expand each bounded text character to a six-character Unicode escape.
  if (raw.length > 3000000) throw Error("Invalid message history");
  const value = JSON.parse(raw);
  if (
    value?.version !== 1 ||
    value.owner !== owner ||
    !Array.isArray(value.entries) ||
    value.entries.length > notificationLimit
  )
    throw Error("Invalid message history");
  const ids = new Set<string>();
  for (const row of value.entries) {
    if (
      !row ||
      typeof row.id !== "string" ||
      row.id.length > 100 ||
      ids.has(row.id) ||
      !["error", "info", "success"].includes(row.kind) ||
      typeof row.title !== "string" ||
      row.title.length > 160 ||
      typeof row.message !== "string" ||
      !row.message ||
      row.message.length > 8192 ||
      !Number.isSafeInteger(row.at) ||
      row.at < 0 ||
      row.at > 8640000000000000 ||
      !Number.isSafeInteger(row.count) ||
      row.count < 1 ||
      typeof row.read !== "boolean"
    )
      throw Error("Invalid message history");
    ids.add(row.id);
  }
  return value.entries.map((row: NotificationEntry) => ({
    id: row.id,
    kind: row.kind,
    at: row.at,
    count: row.count,
    read: row.read,
    title: notificationText(row.title),
    message: notificationText(row.message),
  }));
}

/** One local, bounded history per authority/account. Toasts and callbacks never survive an owner generation. */
export function createNotifications(storage: Pick<Storage, "getItem" | "setItem">, now = Date.now) {
  const [entries, setEntries] = createSignal<readonly NotificationEntry[]>([]);
  const [toasts, setToasts] = createSignal<readonly string[]>([]);
  const [storageError, setStorageError] = createSignal("");
  const confirmations = createConfirmationToasts(storage);
  const callbacks = new Map<string, () => void>();
  const [identity, setIdentity] = createSignal<object>({});
  let owner: string | undefined,
    blocked = false,
    sequence = 0;
  const key = () => prefix + encodeURIComponent(owner!);
  function persist() {
    if (!owner || blocked) return;
    try {
      storage.setItem(key(), JSON.stringify({ version: 1, owner, entries: entries() }));
      setStorageError("");
    } catch {
      setStorageError(t("L’historique des messages ne peut pas être enregistré sur cet appareil."));
    }
  }
  function activate(next: string | undefined) {
    batch(() => {
      owner = next;
      setIdentity({});
      callbacks.clear();
      blocked = false;
      setEntries([]);
      setToasts([]);
      setStorageError("");
      if (!owner) return;
      try {
        const raw = storage.getItem(key());
        if (raw !== null) setEntries(parse(raw, owner));
      } catch {
        blocked = true;
        setStorageError(
          t("L’historique des messages est illisible. Il est conservé sur cet appareil."),
        );
      }
    });
  }
  const dismiss = (id: string, expected = identity(), acknowledged = true) => {
    if (expected !== identity()) return;
    setToasts((held) => held.filter((value) => value !== id));
    const callback = callbacks.get(id);
    callbacks.delete(id);
    if (acknowledged) callback?.();
  };
  return {
    entries,
    toasts,
    storageError,
    activate,
    identity,
    confirmationToasts: confirmations.enabled,
    preferenceError: confirmations.error,
    /** Turning confirmations off also retires those on screen; errors always remain visible. */
    setConfirmationToasts(value: boolean) {
      batch(() => {
        confirmations.choose(value);
        if (confirmations.enabled()) return;
        setToasts((held) =>
          held.filter((id) => entries().find((row) => row.id === id)?.kind === "error"),
        );
      });
    },
    unread: () => entries().filter((row) => !row.read).length,
    publish(input: NotificationInput, expected = identity()) {
      if (expected !== identity()) return;
      const message = notificationText(input.message);
      if (!message) return;
      // Muted confirmations stay in history without replacing the toast by an unread badge.
      const muted = input.kind !== "error" && !confirmations.enabled();
      const at = now(),
        title = notificationText(input.title).slice(0, 160);
      const prior = entries().find(
        (row) =>
          row.message === message &&
          row.title === title &&
          row.kind === input.kind &&
          at - row.at >= 0 &&
          at - row.at < 30000,
      );
      // Multiple presenters of the same failure are one event, rather than a notification storm.
      if (prior && at - prior.at < 1000) {
        if (input.toast === false) setToasts((held) => held.filter((id) => id !== prior.id));
        return prior.id;
      }
      let id = prior?.id ?? `${at}-${++sequence}`;
      while (!prior && entries().some((row) => row.id === id)) id = `${at}-${++sequence}`;
      const row: NotificationEntry = {
        id,
        kind: input.kind,
        title,
        message,
        at,
        count: (prior?.count ?? 0) + 1,
        read: muted,
      };
      batch(() => {
        setEntries((held) =>
          [row, ...held.filter((entry) => entry.id !== row.id)].slice(0, notificationLimit),
        );
        setToasts((held) => {
          const active = held.filter(
            (id) => entries().some((entry) => entry.id === id) && id !== row.id,
          );
          return muted || input.toast === false ? active : [...active, row.id].slice(-3);
        });
        for (const id of callbacks.keys())
          if (!entries().some((entry) => entry.id === id)) callbacks.delete(id);
        persist();
      });
      return row.id;
    },
    dismiss,
    onDismiss(id: string, callback: () => void, expected = identity()) {
      if (expected !== identity()) return () => {};
      callbacks.set(id, callback);
      return () => {
        if (expected === identity() && callbacks.get(id) === callback) callbacks.delete(id);
      };
    },
    readAll(expected = identity()) {
      if (expected !== identity()) return;
      setEntries((held) => held.map((row) => (row.read ? row : { ...row, read: true })));
      persist();
    },
    clear(expected = identity()) {
      if (expected !== identity()) return;
      blocked = false;
      callbacks.clear();
      batch(() => {
        setEntries([]);
        setToasts([]);
        persist();
      });
    },
  };
}
export type Notifications = ReturnType<typeof createNotifications>;

/** Summary and full diagnostics differ only for multiline or long messages. */
export function notificationPreview(message: string): string {
  const first = message.split("\n")[0] ?? "";
  return first.length > 220 ? first.slice(0, 220) + "…" : first;
}

/** Five readable seconds per actual occurrence; read/unread updates never restart the clock. */
export function createNotificationLifetime(
  entry: () => Pick<NotificationEntry, "id" | "at">,
  paused: () => boolean,
) {
  const occurrence = createMemo(() => `${entry().id}/${entry().at}`);
  const state = createFeedback(occurrence, () => 5000);
  createEffect(() => state.pause(paused()));
  return state;
}
