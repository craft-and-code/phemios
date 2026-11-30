import { t } from "../i18n";
import { columns, type Fields } from "./model";
export interface RecordingMatch {
  id: string;
  score: number;
  title: string;
  artist: string;
  album: string;
}
export interface Edition {
  id: string;
  title: string;
  artist: string;
  date: string;
  country: string;
  format: string;
  description: string;
  barcode: string;
}
export interface EditionPage {
  items: Edition[];
  next_offset: number | null;
  total: number;
}
export interface Position {
  track: number;
  disc: number;
  recording_id: string | null;
  release_track_id?: string | undefined;
  fields: Fields;
}
export const mbid = (s: unknown): s is string =>
  typeof s === "string" && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const invalid = () => Error(t("Réponse d’identification invalide."));
function object(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  return raw as Record<string, unknown>;
}
function text(raw: unknown, limit = 1024): string {
  if (typeof raw !== "string" || raw.length > limit || raw.includes("\0")) throw invalid();
  return raw;
}
export function parseMatches(raw: unknown): RecordingMatch[] {
  if (!Array.isArray(raw) || raw.length > 20) throw invalid();
  const ids = new Set<string>();
  return raw.map((value) => {
    const r = object(value);
    if (
      !mbid(r.id) ||
      ids.has(r.id) ||
      typeof r.score !== "number" ||
      !Number.isFinite(r.score) ||
      r.score < 0 ||
      r.score > 1
    )
      throw invalid();
    ids.add(r.id);
    return {
      id: r.id,
      score: r.score,
      title: text(r.title, 512),
      artist: text(r.artist),
      album: text(r.album, 512),
    };
  });
}
export function parseEditions(raw: unknown, recording: string, offset: number): EditionPage {
  const r = object(raw);
  if (
    r.recording_id !== recording ||
    r.offset !== offset ||
    !Array.isArray(r.items) ||
    r.items.length > 25 ||
    !Number.isSafeInteger(r.total) ||
    (r.total as number) < offset + r.items.length
  )
    throw invalid();
  const total = r.total as number,
    next = offset + r.items.length;
  if (r.next_offset !== (next < total ? next : null) || (next < total && !r.items.length))
    throw invalid();
  const ids = new Set<string>();
  const items = r.items.map((value) => {
    const row = object(value);
    if (!mbid(row.id) || ids.has(row.id)) throw invalid();
    ids.add(row.id);
    return {
      id: row.id,
      title: text(row.title, 512),
      artist: text(row.artist),
      date: text(row.date, 32),
      country: text(row.country, 8),
      format: text(row.format, 512),
      description: text(row.description, 512),
      barcode: text(row.barcode, 128),
    };
  });
  return { items, total, next_offset: r.next_offset as number | null };
}
export function parsePositions(raw: unknown, release: string): Position[] {
  const r = object(raw);
  if (
    r.source !== `https://musicbrainz.org/release/${release}` ||
    !Array.isArray(r.items) ||
    r.items.length > 4096
  )
    throw invalid();
  const positions = new Set<string>();
  return r.items.map((value) => {
    const row = object(value),
      key = `${row.disc}:${row.track}`;
    if (
      ![row.track, row.disc].every(
        (n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 65535,
      ) ||
      positions.has(key) ||
      (row.recording_id !== null && !mbid(row.recording_id))
    )
      throw invalid();
    positions.add(key);
    const fields = object(row.fields);
    for (const [name, values] of Object.entries(fields))
      if (
        !columns.some(([k]) => k === name) ||
        !Array.isArray(values) ||
        values.length > 32 ||
        values.some((v) => typeof v !== "string" || v.length > 16384 || v.includes("\0"))
      )
        throw invalid();
    return {
      track: row.track as number,
      disc: row.disc as number,
      recording_id: row.recording_id as string | null,
      release_track_id: mbid(row.release_track_id) ? row.release_track_id : undefined,
      fields: fields as Fields,
    };
  });
}
