import { t } from "../i18n";
import { referenceSource } from "./sources";
import { record } from "./track-page";

interface Page<T> {
  items: T[];
  total: number;
}
export interface MusicLink {
  reference: string;
  title: string;
  album_title?: string | null;
  release?: string | null;
  roles?: string[];
  qualifiers?: string[];
}
export interface Membership {
  reference: string | null;
  contributor?: { reference: string } | null;
  name: string;
  credited_as: string | null;
  artist_mbid: string;
  side: "member" | "group";
  role: string;
  attributes: string[];
  began: string | null;
  ended: string | null;
  over: boolean | null;
  source: string;
}
export interface TrackVersions {
  same_recording: Page<MusicLink>;
  same_work: Page<MusicLink>;
}
export interface ArtistRelations {
  display?: ArtistDisplay;
  displayEditable?: boolean;
  portrait?: ContributorPortrait;
  memberships?: Page<Membership>;
  credit_contributions?: { tracks: Page<MusicLink>; editions: Page<MusicLink> };
}

const invalid = () => new Error(t("Relations musicales Aède invalides."));
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
const nullableText = (v: unknown) => v === null || typeof v === "string";
const identity = (v: unknown, kind: string, owner: string) =>
  text(v) &&
  v.startsWith(`${kind}:`) &&
  v.length > kind.length + 1 &&
  !v.includes("\0") &&
  referenceSource(v) === referenceSource(owner);

function page<T>(value: unknown, parse: (row: unknown) => T, limit = 100): Page<T> {
  const p = record(value);
  if (
    !Array.isArray(p.items) ||
    p.items.length > limit ||
    !Number.isSafeInteger(p.total) ||
    Number(p.total) < p.items.length ||
    p.items.length !== Math.min(Number(p.total), limit)
  )
    throw invalid();
  return { items: p.items.map(parse), total: Number(p.total) };
}
function links(
  value: unknown,
  kind: "track" | "release",
  owner: string,
  field?: "roles" | "qualifiers",
  limit = 100,
) {
  const result = page<MusicLink>(
    value,
    (value) => {
      const row = record(value);
      if (
        !identity(row.reference, kind, owner) ||
        !text(row.title) ||
        (kind === "track" &&
          (!nullableText(row.album_title) ||
            (row.release !== null && !identity(row.release, "release", owner)))) ||
        (field !== undefined && !strings(row[field]))
      )
        throw invalid();
      return row as unknown as MusicLink;
    },
    limit,
  );
  if (new Set(result.items.map((row) => row.reference)).size !== result.items.length)
    throw invalid();
  return result;
}

/** Additive data, always scoped to the same catalogue as the opened track. */
export function parseTrackVersions(value: unknown, owner: string): TrackVersions | undefined {
  if (value === undefined) return undefined;
  const r = record(value);
  const same_recording = links(r.same_recording, "track", owner);
  const same_work = links(r.same_work, "track", owner, "qualifiers");
  const refs = new Set([owner, ...same_recording.items.map((item) => item.reference)]);
  if (
    refs.size !== same_recording.items.length + 1 ||
    same_work.items.some((item) => refs.has(item.reference))
  )
    throw invalid();
  return { same_recording, same_work };
}

/** Legacy servers may omit the projections; never accept another artist's data. */
export function parseArtistRelations(
  value: unknown,
  owner: string,
  complete = false,
): ArtistRelations {
  const r = record(value);
  if (r.reference !== owner) throw invalid();
  const limit = complete ? 4096 : 100;
  const result: ArtistRelations = {};
  if (r.sort_name !== undefined || r.aliases !== undefined) result.display = parseArtistDisplay(r);
  if (r.artist_display_editable === true) result.displayEditable = true;
  if (r.portrait !== undefined) result.portrait = parseContributorPortrait(r.portrait);
  if (r.memberships !== undefined)
    result.memberships = page<Membership>(
      r.memberships,
      (value) => {
        const row = record(value);
        const contributor = row.contributor == null ? null : record(row.contributor);
        if (
          (row.reference !== null && !identity(row.reference, "artist", owner)) ||
          (contributor !== null && !identity(contributor.reference, "artist", owner)) ||
          !text(row.name) ||
          !text(row.artist_mbid) ||
          !text(row.role) ||
          !text(row.source) ||
          (row.side !== "member" && row.side !== "group") ||
          !strings(row.attributes) ||
          ![row.began, row.ended, row.credited_as].every(nullableText) ||
          (row.over !== null && typeof row.over !== "boolean")
        )
          throw invalid();
        return row as unknown as Membership;
      },
      limit,
    );
  if (r.credit_contributions !== undefined) {
    const c = record(r.credit_contributions);
    result.credit_contributions = {
      tracks: links(c.tracks, "track", owner, "roles", limit),
      editions: links(c.editions, "release", owner, "roles", limit),
    };
  }
  if (
    complete &&
    [
      result.memberships,
      result.credit_contributions?.tracks,
      result.credit_contributions?.editions,
    ].some((page) => page && page.items.length !== page.total)
  )
    throw invalid();
  return result;
}
import { parseArtistDisplay, type ArtistDisplay } from "./catalogue-evidence";
import { parseContributorPortrait, type ContributorPortrait } from "./music-entity";
