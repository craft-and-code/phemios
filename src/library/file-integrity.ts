import { t } from "../i18n";
import { referenceSource, type SourceId } from "./sources";
export const integrityRoot = "/api/admin/v1/library-tools/integrity";
export const integrityLabels = {
  pending: "Sans référence",
  reference: "Référence initiale",
  unchanged: "Identique à la référence",
  changed: "Différent de la référence",
  missing: "Fichier absent",
  unreadable: "Illisible",
  unavailable: "Volume indisponible",
} as const;
export type IntegrityStatus = keyof typeof integrityLabels;
export type IntegrityMode = "missing" | "all" | "resume";
export type DuplicateKind = "file" | "pcm" | "acoustic";
export interface IntegrityFile {
  id: string;
  path: string;
  reference: string | null;
  title: string;
  current: boolean;
  reference_digest: { sha256: string; md5: string; crc32: string } | null;
  reference_at: number | null;
  last: {
    at: number;
    status: Exclude<IntegrityStatus, "pending">;
    pcm_status: "not_requested" | "measured" | "unsupported" | "error";
  } | null;
}
export interface IntegrityRun {
  id: number;
  audio: boolean;
  done: number;
  total: number;
  cancelled: boolean;
  started_at: number;
  finished_at: number | null;
}
export interface IntegrityPage {
  version: 1;
  offset: number;
  limit: number;
  total: number;
  library_total: number;
  counts: Partial<Record<IntegrityStatus, number>>;
  items: IntegrityFile[];
  last_run: IntegrityRun | null;
}
export interface DuplicatePage {
  version: 1;
  kind: DuplicateKind;
  offset: number;
  limit: number;
  total: number;
  library_total: number;
  items: { id: string; kind: DuplicateKind; total: number; items: IntegrityFile[] }[];
}
const invalid = () => Error(t("Réponse d’intégrité Aède invalide."));
const object = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  return raw as Record<string, unknown>;
};
const count = (raw: unknown): raw is number => Number.isSafeInteger(raw) && Number(raw) >= 0;
const text = (raw: unknown, max = 32768): raw is string =>
  typeof raw === "string" && raw.length <= max;
const digest = (raw: unknown) => {
  const r = object(raw);
  return (
    typeof r.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(r.sha256) &&
    typeof r.md5 === "string" &&
    /^[a-f0-9]{32}$/.test(r.md5) &&
    typeof r.crc32 === "string" &&
    /^[a-f0-9]{8}$/.test(r.crc32)
  );
};
function file(raw: unknown, source: SourceId): IntegrityFile {
  const r = object(raw);
  if (
    !text(r.id, 16) ||
    !/^[a-f0-9]{16}$/.test(r.id) ||
    !text(r.path) ||
    !text(r.title) ||
    typeof r.current !== "boolean" ||
    !(
      r.reference === null ||
      (text(r.reference) &&
        r.reference.startsWith("track:") &&
        referenceSource(r.reference) === source)
    ) ||
    !(r.reference_at === null || count(r.reference_at)) ||
    !(r.reference_digest === null || digest(r.reference_digest))
  )
    throw invalid();
  if (r.last !== null) {
    const l = object(r.last);
    if (
      !count(l.at) ||
      !text(l.status) ||
      l.status === "pending" ||
      !Object.hasOwn(integrityLabels, l.status) ||
      !["not_requested", "measured", "unsupported", "error"].includes(String(l.pcm_status))
    )
      throw invalid();
  }
  return r as unknown as IntegrityFile;
}
function page(raw: unknown, offset: number, limit: number) {
  const r = object(raw);
  if (
    r.version !== 1 ||
    r.offset !== offset ||
    r.limit !== limit ||
    !count(r.total) ||
    !count(r.library_total) ||
    !Array.isArray(r.items) ||
    r.items.length !== Math.min(limit, Math.max(0, r.total - offset))
  )
    throw invalid();
  return r;
}
/** Only the engine interprets references, source state and duplicate evidence. */
export function parseIntegrityPage(
  raw: unknown,
  source: SourceId,
  offset = 0,
  limit = 50,
): IntegrityPage {
  const r = page(raw, offset, limit),
    counts = object(r.counts);
  if (
    Object.entries(counts).some(([k, v]) => !Object.hasOwn(integrityLabels, k) || !count(v)) ||
    Object.values(counts).reduce<number>((s, v) => s + Number(v), 0) !== r.library_total
  )
    throw invalid();
  if (r.last_run !== null) {
    const run = object(r.last_run);
    if (
      ![run.id, run.done, run.total, run.started_at].every(count) ||
      Number(run.done) > Number(run.total) ||
      typeof run.audio !== "boolean" ||
      typeof run.cancelled !== "boolean" ||
      !(run.finished_at === null || count(run.finished_at))
    )
      throw invalid();
  }
  return {
    ...r,
    items: (r.items as unknown[]).map((v) => file(v, source)),
  } as unknown as IntegrityPage;
}
export function parseDuplicatePage(
  raw: unknown,
  source: SourceId,
  kind: DuplicateKind,
  offset = 0,
  limit = 20,
): DuplicatePage {
  const r = page(raw, offset, limit);
  if (r.kind !== kind) throw invalid();
  const items = (r.items as unknown[]).map((v) => {
    const g = object(v);
    if (
      !text(g.id, 16) ||
      !/^[a-f0-9]{16}$/.test(g.id) ||
      g.kind !== kind ||
      !count(g.total) ||
      g.total < 2 ||
      !Array.isArray(g.items) ||
      g.items.length !== Math.min(100, g.total)
    )
      throw invalid();
    return { ...g, items: g.items.map((v) => file(v, source)) };
  });
  return { ...r, items } as unknown as DuplicatePage;
}
