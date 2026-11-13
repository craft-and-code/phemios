import { t } from "../i18n";
import { referenceSource } from "./sources";
export const reattachmentPath = "/api/me/v1/reattachments";
export type RecoveryView = "waiting" | "history" | "candidates";
export type RecoverySummary = Record<
  "annotations" | "plays" | "counts" | "relations" | "playlists" | "scrobbles",
  number
>;
export interface RecoveryRow {
  reference: string;
  title: string;
  summary: RecoverySummary;
}
export interface RecoveryEvent {
  id: number;
  from: string;
  to: string;
  at: number;
  undone_at: number | null;
  can_undo: boolean;
}
export interface RecoveryCandidate {
  reference: string;
  title: string;
  detail: string;
}
export interface RecoveryPage<T> {
  view: RecoveryView;
  total: number;
  offset: number;
  limit: number;
  items: T[];
}
export interface RecoveryPreview {
  from: string;
  to: string;
  id: number | null;
  undo: boolean;
  applied: boolean;
  revision: string;
  summary: RecoverySummary;
}
export type RecoveryIntent = { from: string; to: string } | { id: number };
const fields = ["annotations", "plays", "counts", "relations", "playlists", "scrobbles"] as const;
const fail = () => new Error(t("Réponse de réassociation Aède invalide."));
const object = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fail();
  return raw as Record<string, unknown>;
};
const integer = (raw: unknown): raw is number => Number.isSafeInteger(raw) && Number(raw) >= 0;
const reference = (raw: unknown, source: string): raw is string =>
  typeof raw === "string" &&
  /^(artist|release|track|recording|work|release_group|label|genre):.+/.test(raw) &&
  raw.length <= 4096 &&
  // oxlint-disable-next-line no-control-regex -- reject malformed external identities
  !/[\u0000-\u001f\u007f]/.test(raw) &&
  referenceSource(raw) === source;
function summary(raw: unknown): RecoverySummary {
  const row = object(raw);
  if (fields.some((key) => !integer(row[key]))) throw fail();
  return Object.fromEntries(fields.map((key) => [key, row[key]])) as RecoverySummary;
}
export function recoveryPage<T>(
  raw: unknown,
  view: RecoveryView,
  offset: number,
  source: string,
  from?: string,
): RecoveryPage<T> {
  const row = object(raw);
  if (
    row.view !== view ||
    row.offset !== offset ||
    row.limit !== 50 ||
    !integer(row.total) ||
    !Array.isArray(row.items) ||
    row.items.length !== Math.min(50, Math.max(0, row.total - offset))
  )
    throw fail();
  const seen = new Set<string | number>();
  for (const item of row.items) {
    const r = object(item);
    if (view === "history") {
      if (
        !integer(r.id) ||
        !r.id ||
        !reference(r.from, source) ||
        !reference(r.to, source) ||
        r.from.split(":")[0] !== r.to.split(":")[0] ||
        !integer(r.at) ||
        !(r.undone_at === null || integer(r.undone_at)) ||
        typeof r.can_undo !== "boolean" ||
        (r.undone_at !== null && r.can_undo)
      )
        throw fail();
      if (seen.has(r.id)) throw fail();
      seen.add(r.id);
    } else {
      if (
        !reference(r.reference, source) ||
        typeof r.title !== "string" ||
        (from && r.reference.split(":")[0] !== from.split(":")[0])
      )
        throw fail();
      if (seen.has(r.reference)) throw fail();
      seen.add(r.reference);
      if (view === "waiting") summary(r.summary);
      else if (typeof r.detail !== "string") throw fail();
    }
  }
  return row as unknown as RecoveryPage<T>;
}
export function recoveryPreview(
  raw: unknown,
  intent: RecoveryIntent,
  applied = false,
): RecoveryPreview {
  const row = object(raw),
    undo = "id" in intent;
  if (
    typeof row.from !== "string" ||
    typeof row.to !== "string" ||
    row.undo !== undo ||
    row.applied !== applied ||
    typeof row.revision !== "string" ||
    !/^[a-f0-9]{16}$/.test(row.revision) ||
    !(row.id === null || (integer(row.id) && row.id > 0)) ||
    (undo ? row.id !== intent.id : row.from !== intent.from || row.to !== intent.to) ||
    (applied && row.id === null)
  )
    throw fail();
  const source = referenceSource(String(row.from));
  if (
    !reference(row.from, source) ||
    !reference(row.to, source) ||
    row.from.split(":")[0] !== row.to.split(":")[0]
  )
    throw fail();
  return { ...row, summary: summary(row.summary) } as unknown as RecoveryPreview;
}
export function recoveryForget(raw: unknown, from: string, applied: boolean) {
  const row = object(raw);
  if (
    row.from !== from ||
    !reference(row.from, referenceSource(from)) ||
    row.applied !== applied ||
    typeof row.revision !== "string" ||
    !/^[a-f0-9]{16}$/.test(row.revision)
  )
    throw fail();
  return { reference: from, revision: row.revision, summary: summary(row.summary) };
}
export type RecoveryForget = ReturnType<typeof recoveryForget>;
export interface RecoveryForgetAll {
  total: number;
  revision: string;
  summary: RecoverySummary;
}
export function recoveryForgetAll(raw: unknown, confirmed?: RecoveryForgetAll): RecoveryForgetAll {
  const row = object(raw);
  if (
    !integer(row.total) ||
    row.applied !== !!confirmed ||
    typeof row.revision !== "string" ||
    !/^[a-f0-9]{16}$/.test(row.revision)
  )
    throw fail();
  const counts = summary(row.summary);
  if (
    confirmed &&
    (!confirmed.total ||
      row.total !== confirmed.total ||
      row.revision !== confirmed.revision ||
      fields.some((key) => counts[key] !== confirmed.summary[key]))
  )
    throw fail();
  return { total: row.total, revision: row.revision, summary: counts };
}
export const recoveryLabels: Record<keyof RecoverySummary, string> = {
  annotations: "Annotations",
  plays: "Écoutes",
  counts: "Compteurs",
  relations: "Liens annotés",
  playlists: "Listes de lecture",
  scrobbles: "Écoutes déclarées par un autre lecteur",
};
