import { t } from "../i18n";
import { referenceSource, type SourceId } from "./sources";
import type { QueueSearchItem } from "./queue-search";
export interface PlaybackAlarm {
  id: string;
  at: number;
  os?: boolean;
  selection: QueueSearchItem;
  status: "arming" | "scheduled" | "starting" | "started" | "missed" | "failed";
  message: string;
}
const invalid = () => Error(t("Réveils enregistrés invalides."));
/** Retain one opaque Aède selector, never a snapshot of expanded tracks or credentials. */
export function alarmSelection(raw: unknown, source: SourceId): QueueSearchItem {
  const row = raw as QueueSearchItem;
  const text = (value: unknown, limit: number): value is string =>
    typeof value === "string" && !!value.trim() && value.length <= limit && !/\p{Cc}/u.test(value);
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    row.source !== source ||
    !text(row.title, 512) ||
    [row.reference, row.collection, row.playlist].filter((v) => v !== undefined).length !== 1
  )
    throw invalid();
  if (
    row.reference !== undefined &&
    (!text(row.reference, 2048) ||
      !/^(release|artist|track):.+/.test(row.reference) ||
      referenceSource(row.reference) !== source)
  )
    throw invalid();
  if (row.collection !== undefined && !text(row.collection, 2048)) throw invalid();
  if (
    row.playlist !== undefined &&
    (!row.playlist ||
      !["files", "exports"].includes(row.playlist.kind) ||
      !text(row.playlist.id, 2048))
  )
    throw invalid();
  return {
    key: row.reference ?? row.collection ?? row.playlist!.id,
    source,
    title: row.title,
    detail: "",
    ...(row.reference === undefined ? {} : { reference: row.reference }),
    ...(row.collection === undefined ? {} : { collection: row.collection }),
    ...(row.playlist === undefined
      ? {}
      : { playlist: { id: row.playlist.id, kind: row.playlist.kind } }),
  };
}
/** Validate the complete owner wrapper before accepting or overwriting any local alarm bytes. */
export function parseAlarms(raw: string | null, owner: string, source: SourceId): PlaybackAlarm[] {
  if (raw === null) return [];
  if (raw.length > 131072) throw invalid();
  const value = JSON.parse(raw);
  if (
    !value ||
    value.version !== 1 ||
    value.owner !== owner ||
    !Array.isArray(value.items) ||
    value.items.length > 32 ||
    Object.keys(value).some((key) => !["version", "owner", "items"].includes(key))
  )
    throw invalid();
  const ids = new Set<string>();
  return value.items.map((item: PlaybackAlarm) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,80}$/.test(item.id) ||
      ids.has(item.id) ||
      !Number.isSafeInteger(item.at) ||
      item.at <= 0 ||
      item.at > 8640000000000000 ||
      !["arming", "scheduled", "starting", "started", "missed", "failed"].includes(item.status) ||
      typeof item.message !== "string" ||
      item.message.length > 2048 ||
      Object.keys(item).some(
        (key) => !["id", "at", "selection", "status", "message", "os"].includes(key),
      )
    )
      throw invalid();
    if (item.os !== undefined && typeof item.os !== "boolean") throw invalid();
    ids.add(item.id);
    return { ...item, selection: alarmSelection(item.selection, source) };
  });
}
/** Reject daylight-saving gaps instead of silently moving the selected local date/time. */
export function alarmDate(raw: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) throw Error(t("Date de réveil invalide."));
  const date = new Date(raw);
  const fields = [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
  ];
  const expected = raw.split(/[-T:]/).map(Number);
  if (!Number.isFinite(date.getTime()) || fields.some((v, i) => v !== expected[i]))
    throw Error(t("Cette heure locale n’existe pas. Choisissez une autre heure."));
  return date.getTime();
}

/** One local partition follows the existing stable native/remote account namespace. */
export const alarmStorageKey = (owner: string) => "phemios.alarms.v1:" + encodeURIComponent(owner);
/** A native launch id admits only its still-pending near deadline, including after cold startup. */
export function timelyAlarmWake(item: PlaybackAlarm, id: string | undefined, now: number) {
  return (
    item.status === "scheduled" &&
    item.os === true &&
    item.id === id &&
    item.at <= now &&
    now - item.at <= 60000
  );
}
