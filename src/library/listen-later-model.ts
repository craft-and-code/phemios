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
export interface ListenLaterSnapshot {
  items: ListenLaterItem[];
  artists: { reference: string; selected: boolean; partial: boolean }[];
}
/** Private projections retain canonical source-qualified identities and explicit unavailable targets. */
export function parseListenLater(raw: unknown, source: SourceId): ListenLaterSnapshot {
  const bad = () => new Error(t("Liste À écouter plus tard Aède invalide."));
  if (!raw || typeof raw !== "object") throw bad();
  const value = raw as {
    version: unknown;
    items: ListenLaterItem[];
    artists: ListenLaterSnapshot["artists"];
  };
  const ref = (reference: unknown, kind: "artist" | "release" | "item" = "item") =>
    typeof reference === "string" &&
    reference.length <= 16384 &&
    !/\p{Cc}/u.test(reference) &&
    (kind === "item"
      ? /^(release|track):.+/
      : kind === "artist"
        ? /^artist:.+/
        : /^release:.+/
    ).test(reference) &&
    referenceSource(reference) === source;
  if (
    value.version !== 1 ||
    !Array.isArray(value.items) ||
    value.items.length > 256 ||
    !Array.isArray(value.artists) ||
    value.artists.length > 250000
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
  const artists = value.artists.map((row) => {
    if (
      !row ||
      !ref(row.reference, "artist") ||
      typeof row.selected !== "boolean" ||
      typeof row.partial !== "boolean" ||
      row.selected === row.partial
    )
      throw bad();
    return { ...row };
  });
  if (
    new Set(items.map((row) => row.reference)).size !== items.length ||
    new Set(artists.map((row) => row.reference)).size !== artists.length
  )
    throw bad();
  return { items, artists };
}
