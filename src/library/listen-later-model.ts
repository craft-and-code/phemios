import { referenceSource, type SourceId } from "./sources";
import { t } from "../i18n";
export interface ListenLaterItem {
  reference: string;
  release?: string;
  title: string | null;
  available: boolean;
  added_at: number;
  completed_tracks: number;
  track_count: number;
  progress_limited: boolean;
}
type ListenLaterGroup = { reference: string; selected: boolean; partial: boolean };
export interface ListenLaterSnapshot {
  items: ListenLaterItem[];
  artists: ListenLaterGroup[];
  labels?: ListenLaterGroup[];
}
/** Private projections retain canonical source-qualified identities and explicit unavailable targets. */
export function parseListenLater(
  raw: unknown,
  source: SourceId,
  previous: readonly ListenLaterItem[] = [],
): ListenLaterSnapshot {
  const bad = () => new Error(t("Liste À écouter plus tard Aède invalide."));
  if (!raw || typeof raw !== "object") throw bad();
  const value = raw as {
    version: unknown;
    order?: unknown;
    items: ListenLaterItem[];
    artists: ListenLaterGroup[];
    labels?: ListenLaterGroup[];
  };
  const ref = (reference: unknown, kind: "artist" | "label" | "release" | "item" = "item") =>
    typeof reference === "string" &&
    reference.length <= 16384 &&
    !/\p{Cc}/u.test(reference) &&
    (kind === "item"
      ? /^(release|track):.+/.test(reference)
      : reference.startsWith(kind + ":") && reference.length > kind.length + 1) &&
    referenceSource(reference) === source;
  if (
    value.version !== 1 ||
    !Array.isArray(value.items) ||
    value.items.length > 256 ||
    !Array.isArray(value.artists) ||
    value.artists.length > 250000 ||
    (value.labels !== undefined && (!Array.isArray(value.labels) || value.labels.length > 250000))
  )
    throw bad();
  const items = value.items.map((row) => {
    if (
      !row ||
      !ref(row.reference) ||
      (row.release !== undefined &&
        (!row.available || !row.reference.startsWith("track:") || !ref(row.release, "release"))) ||
      !(row.title === null || (typeof row.title === "string" && row.title.length <= 65536)) ||
      typeof row.available !== "boolean" ||
      row.available !== (row.title !== null) ||
      ![row.added_at, row.completed_tracks, row.track_count].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      row.track_count < 1 ||
      row.track_count > 4096 ||
      row.completed_tracks > row.track_count ||
      typeof row.progress_limited !== "boolean"
    )
      throw bad();
    return { ...row };
  });
  const groups = (rows: ListenLaterGroup[], kind: "artist" | "label") => {
    const unique = new Set<string>();
    return rows.map((row) => {
      if (
        !row ||
        !ref(row.reference, kind) ||
        typeof row.selected !== "boolean" ||
        typeof row.partial !== "boolean" ||
        row.selected === row.partial ||
        unique.has(row.reference)
      )
        throw bad();
      unique.add(row.reference);
      return { ...row };
    });
  };
  const artists = groups(value.artists, "artist");
  const labels = groups(value.labels ?? [], "label");
  if (new Set(items.map((row) => row.reference)).size !== items.length) throw bad();
  if (value.order !== "insertion") {
    // Older Aède timestamps only have second precision. Keep known items ahead of new ties.
    const positions = new Map(previous.map((row, index) => [row.reference, index]));
    items.sort(
      (a, b) =>
        a.added_at - b.added_at ||
        (positions.get(a.reference) ?? previous.length) -
          (positions.get(b.reference) ?? previous.length),
    );
  }
  return { items, artists, labels };
}
