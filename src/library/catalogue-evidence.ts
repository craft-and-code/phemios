import { t } from "../i18n";
import { record } from "./track-page";

export interface ArtistDisplay {
  sort_name: string;
  aliases: string[];
}
export function parseArtistDisplay(value: unknown): ArtistDisplay {
  const row = record(value);
  if (
    typeof row.sort_name !== "string" ||
    !Array.isArray(row.aliases) ||
    !row.aliases.every((alias) => typeof alias === "string")
  )
    throw Error(t("Noms d’artiste Aède invalides."));
  return { sort_name: row.sort_name, aliases: row.aliases as string[] };
}

export interface AcousticIdentity {
  fingerprint: { data: string; seconds: number } | null;
  acoustid: {
    recording: string | null;
    score: number | null;
    title: string | null;
    artists: string[];
    album: string | null;
    fetched_at: number;
    stale: boolean;
  } | null;
}
const date = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e12;
const nullableText = (value: unknown) => value === null || typeof value === "string";
const score = (value: unknown) =>
  value === null ||
  (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100);

/** A stored fingerprint and an external AcoustID answer are independent observations. */
export function parseAcousticIdentity(value: unknown): AcousticIdentity {
  const row = record(value);
  const invalid = () => Error(t("Identification acoustique Aède invalide."));
  if (row.fingerprint !== null) {
    const print = record(row.fingerprint);
    if (
      typeof print.data !== "string" ||
      !print.data.length ||
      print.data.length > 65_536 ||
      !/^[A-Za-z0-9+/_=-]+$/.test(print.data) ||
      !date(print.seconds) ||
      Number(print.seconds) <= 0
    )
      throw invalid();
  }
  if (row.acoustid !== null) {
    const answer = record(row.acoustid);
    if (
      ![answer.title, answer.album, answer.recording].every(nullableText) ||
      !score(answer.score) ||
      !Array.isArray(answer.artists) ||
      !answer.artists.every((name) => typeof name === "string") ||
      !date(answer.fetched_at) ||
      typeof answer.stale !== "boolean"
    )
      throw invalid();
  }
  return row as unknown as AcousticIdentity;
}

export interface Observation {
  source: string;
  source_id: string | null;
  fetched_at: number;
  confidence: "identified" | "matched";
  score?: number;
  trusted: boolean;
  review: "accepted" | "rejected" | null;
  identity_conflict: boolean;
  local_mbid: string | null;
  facts_truncated: boolean;
  details_withheld?: boolean;
  facts: Record<string, unknown>;
  differences: { field: string; source: string; local: string }[];
}
export function parseProvenance(value: unknown, reference: string) {
  const row = record(value);
  const invalid = () => Error(t("Provenance Aède invalide."));
  if (
    row.reference !== reference ||
    !Array.isArray(row.records) ||
    !date(row.total) ||
    row.records.length !== Math.min(32, Number(row.total))
  )
    throw invalid();
  for (const value of row.records) {
    const claim = record(value);
    if (
      typeof claim.source !== "string" ||
      !nullableText(claim.source_id) ||
      !nullableText(claim.local_mbid) ||
      !date(claim.fetched_at) ||
      (claim.confidence !== "identified" &&
        (claim.confidence !== "matched" || claim.score == null || !score(claim.score))) ||
      ![null, "accepted", "rejected"].includes(claim.review as string | null) ||
      ![claim.trusted, claim.identity_conflict, claim.facts_truncated].every(
        (flag) => typeof flag === "boolean",
      ) ||
      (claim.details_withheld !== undefined && typeof claim.details_withheld !== "boolean") ||
      !Array.isArray(claim.differences) ||
      !claim.differences.every((entry) => {
        const pair = record(entry);
        return [pair.field, pair.local, pair.source].every((text) => typeof text === "string");
      })
    )
      throw invalid();
    record(claim.facts);
  }
  return { total: Number(row.total), records: row.records as Observation[] };
}
