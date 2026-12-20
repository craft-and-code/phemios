import { t } from "../i18n";
/** Text values remain arrays; draft removal never changes the original snapshot. */
export type Fields = Record<string, string[]>;
export interface Snapshot {
  revision: string;
  format: string;
  fields: Fields;
  available: string[];
}
export type CachedSnapshot = Omit<Snapshot, "revision"> & { revision: null };
export interface TagRow {
  reference: string;
  file_name: string;
  cover_reference?: string;
  snapshot: Snapshot | CachedSnapshot;
  draft: Fields;
  /** Explicit assignments must survive a cache preview whose original values may be stale. */
  touched?: readonly string[];
  /** Fields contributed by one proposal, bound to the file analyzed. */
  acoustic?: { revision: string; fields: readonly string[] } | undefined;
  readOnly?: string;
  playback?: import("../library/playback-selection").PlayableSelection;
}
export const columns = [
  ["track", "Piste", 88],
  ["title", "Titre", 260],
  ["artist", "Artiste", 200],
  ["album", "Album", 260],
  ["album_artist", "Artiste de l’album", 220],
  ["composer", "Compositeur", 200],
  ["year", "Année", 110],
  ["genre", "Genre", 180],
  ["disc", "Disque", 100],
  ["comment", "Commentaires", 320],
] as const;
export function different(a: readonly string[] = [], b: readonly string[] = []) {
  return a.length !== b.length || a.some((v, i) => v !== b[i]);
}
export function fieldChanged(row: TagRow, key: string) {
  return (
    different(row.snapshot.fields[key], row.draft[key]) ||
    (row.snapshot.revision === null && !!row.touched?.includes(key))
  );
}
export function changes(row: TagRow): Fields {
  return Object.fromEntries(
    [...new Set([...Object.keys(row.snapshot.fields), ...Object.keys(row.draft)])]
      .filter((key) => fieldChanged(row, key))
      .map((key) => [key, row.draft[key] ?? []]),
  );
}
function shape(raw: unknown): Omit<Snapshot, "revision"> & { revision: unknown } {
  const s = raw as Omit<Snapshot, "revision"> & { revision: unknown };
  if (
    !s ||
    typeof s.format !== "string" ||
    !Array.isArray(s.available) ||
    !s.available.every((v) => typeof v === "string") ||
    !s.fields ||
    typeof s.fields !== "object" ||
    Array.isArray(s.fields) ||
    !Object.values(s.fields).every((v) => Array.isArray(v) && v.every((s) => typeof s === "string"))
  )
    throw Error(t("Réponse de tags invalide."));
  return s;
}
export function snapshot(raw: unknown): Snapshot {
  const s = shape(raw);
  if (typeof s.revision !== "string" || !/^[a-f0-9]{64}$/.test(s.revision))
    throw Error(t("Réponse de tags invalide."));
  return { ...s, revision: s.revision };
}
export function cachedSnapshot(raw: unknown): CachedSnapshot {
  const s = shape(raw);
  if (s.revision !== null) throw Error(t("Réponse de tags invalide."));
  return { ...s, revision: null };
}
export function cellText(key: string, value: string[] = []) {
  return value.join(key === "comment" ? "\n" : "; ");
}
export function cellValues(key: string, value: string) {
  return value === "" ? [] : key === "comment" ? [value] : value.split("; ");
}
