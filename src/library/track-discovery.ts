import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

export type DiscoveryReason =
  | { kind: "work"; title: string }
  | { kind: "credit"; name: string; role: string }
  | { kind: "tempo"; seed_bpm: number; bpm: number };

export interface DiscoveryTrack {
  reference: string;
  title: string;
  release: string | null;
  album_title: string | null;
  artist_name: string | null;
  duration_ms: number | null;
  number: number;
  album_total: number;
  reasons: DiscoveryReason[];
}

const invalid = () => Error(t("Suggestions Aède invalides."));
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const nullable = (value: unknown): value is string | null =>
  value === null || typeof value === "string";
const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const bpm = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;

function parseReason(value: unknown): DiscoveryReason {
  if (!object(value)) throw invalid();
  switch (value.kind) {
    case "work":
      if (typeof value.title === "string") return { kind: "work", title: value.title };
      break;
    case "credit":
      if (text(value.name) && text(value.role))
        return { kind: "credit", name: value.name, role: value.role };
      break;
    case "tempo":
      if (bpm(value.seed_bpm) && bpm(value.bpm))
        return { kind: "tempo", seed_bpm: Number(value.seed_bpm), bpm: Number(value.bpm) };
      break;
  }
  throw invalid();
}

export function parseTrackDiscovery(value: unknown, seed: string): DiscoveryTrack[] {
  if (
    !object(value) ||
    value.reference !== seed ||
    !Array.isArray(value.items) ||
    value.items.length > 24
  )
    throw invalid();
  const source = referenceSource(seed);
  const seen = new Set([seed]);
  return value.items.map((row: unknown) => {
    if (
      !object(row) ||
      !text(row.reference) ||
      !row.reference.startsWith("track:") ||
      referenceSource(row.reference) !== source ||
      seen.has(row.reference) ||
      typeof row.title !== "string" ||
      (row.release !== null &&
        (!text(row.release) ||
          !row.release.startsWith("release:") ||
          referenceSource(row.release) !== source)) ||
      !nullable(row.album_title) ||
      !nullable(row.artist_name) ||
      (row.duration_ms !== null &&
        (typeof row.duration_ms !== "number" ||
          !Number.isSafeInteger(row.duration_ms) ||
          row.duration_ms < 0)) ||
      !positiveInteger(row.number) ||
      !positiveInteger(row.album_total) ||
      row.number > row.album_total ||
      !Array.isArray(row.reasons) ||
      row.reasons.length < 1 ||
      row.reasons.length > 3
    )
      throw invalid();
    const reasons = row.reasons.map(parseReason);
    if (new Set(reasons.map((reason) => reason.kind)).size !== reasons.length) throw invalid();
    seen.add(row.reference);
    return {
      reference: row.reference,
      title: row.title,
      release: row.release,
      album_title: row.album_title,
      artist_name: row.artist_name,
      duration_ms: row.duration_ms,
      number: row.number,
      album_total: row.album_total,
      reasons,
    };
  });
}

export async function readTrackDiscovery(seed: string, owner: AccountSession) {
  return parseTrackDiscovery(
    await requestAede(
      "/api/me/v1/presentation/track-discovery",
      { ref: seed },
      "GET",
      null,
      referenceSource(seed),
      owner,
    ),
    seed,
  );
}

/** A refreshed response must still admit the entire selection in its original order. */
export function confirmedDiscoveryTracks(
  confirmed: readonly DiscoveryTrack[],
  requested: readonly string[],
) {
  const byReference = new Map(confirmed.map((row) => [row.reference, row]));
  return requested.map((reference) => {
    const row = byReference.get(reference);
    if (!row) throw Error(t("Les suggestions ont changé. Actualisez la liste puis réessayez."));
    return row;
  });
}
