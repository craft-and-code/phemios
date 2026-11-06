import { t } from "../i18n";
import { referenceSource } from "./sources";
import { record } from "./track-page";
import { validateCreditDetails, type ExternalTrackCredit } from "./track-detail";

export type MusicEntityKind =
  "work" | "recording" | "release-group" | "contributor" | "participations";
export interface ParticipationPage {
  offset: number;
  limit: number;
  total: number;
  items: { kind: "album" | "track"; reference: string; title: string; detail: string }[];
}
const groupKinds = ["tracks", "recordings", "works", "parents", "movements", "editions"] as const;
type GroupKind = (typeof groupKinds)[number];
const referenceKinds: Record<GroupKind, string> = {
  tracks: "track",
  recordings: "recording",
  works: "work",
  parents: "work",
  movements: "work",
  editions: "release",
};
export interface MusicEntity {
  reference: string;
  title: string;
  mbid: string | null;
  isrc?: string | null;
  artist?: string;
  participations?: ParticipationPage;
  roles?: string[];
  external_credits?: ExternalTrackCredit[];
  groups: {
    kind: GroupKind;
    total: number;
    items: { reference: string; title: string; detail: string }[];
  }[];
}

export function musicEntityLink(reference: string, kind?: MusicEntityKind): string {
  const type = reference.slice(0, reference.indexOf(":"));
  const route =
    kind ?? (type === "release" ? "album" : type === "release_group" ? "release-group" : type);
  return `#/${route}/${encodeURIComponent(reference)}`;
}
function matchingReference(value: unknown, kind: string, owner: string): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(`${kind}:`) &&
    value.length > kind.length + 1 &&
    referenceSource(value) === referenceSource(owner)
  );
}
/** The album and its group always belong to the same engine. */
export function albumReleaseGroup(raw: unknown, owner: string): string | undefined {
  if (raw === undefined) return undefined;
  const row = record(raw);
  return row.reference === owner && matchingReference(row.release_group, "release_group", owner)
    ? row.release_group
    : undefined;
}

export function parseMusicEntity(raw: unknown, expected: string, offset?: number): MusicEntity {
  const value = record(raw);
  const invalid = () => new Error(t("Fiche musicale Aède invalide."));
  const nullable = (v: unknown) => v === null || typeof v === "string";
  if (
    value.reference !== expected ||
    typeof value.title !== "string" ||
    !nullable(value.mbid) ||
    (value.isrc !== undefined && !nullable(value.isrc)) ||
    (value.roles !== undefined &&
      (!Array.isArray(value.roles) || !value.roles.every((role) => typeof role === "string"))) ||
    !Array.isArray(value.groups) ||
    value.groups.length > groupKinds.length
  )
    throw invalid();
  const seen = new Set<GroupKind>();
  for (const group of value.groups) {
    const g = record(group);
    const kind = groupKinds.find((kind) => g.kind === kind);
    if (
      !kind ||
      seen.has(kind) ||
      !Number.isSafeInteger(g.total) ||
      Number(g.total) < 0 ||
      !Array.isArray(g.items) ||
      g.items.length !== Math.min(Number(g.total), 100)
    )
      throw invalid();
    seen.add(kind);
    for (const item of g.items) {
      const row = record(item);
      if (
        !matchingReference(row.reference, referenceKinds[kind], expected) ||
        typeof row.title !== "string" ||
        typeof row.detail !== "string"
      )
        throw invalid();
    }
  }
  if (offset !== undefined) {
    const page = record(value.participations);
    if (
      (value.artist !== undefined && !matchingReference(value.artist, "artist", expected)) ||
      page.offset !== offset ||
      page.limit !== 50 ||
      !Number.isSafeInteger(page.total) ||
      Number(page.total) < 0 ||
      !Array.isArray(page.items) ||
      page.items.length !== Math.min(50, Math.max(0, Number(page.total) - offset))
    )
      throw invalid();
    const references = new Set();
    for (const item of page.items) {
      const row = record(item);
      if (
        (row.kind !== "album" && row.kind !== "track") ||
        !matchingReference(row.reference, row.kind === "album" ? "release" : "track", expected) ||
        typeof row.title !== "string" ||
        typeof row.detail !== "string" ||
        references.has(row.reference)
      )
        throw invalid();
      references.add(row.reference);
    }
  }
  if (value.external_credits !== undefined)
    validateCreditDetails({ credits: [], external_credits: value.external_credits }, expected);
  return value as unknown as MusicEntity;
}
