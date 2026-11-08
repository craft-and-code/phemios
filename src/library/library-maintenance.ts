import { t } from "../i18n";
export interface ForgetFilter {
  kind: "sources" | "analyses";
  source?: string | undefined;
  pending: boolean;
}
export interface ForgetPreview {
  version: 1;
  revision: string;
  filter: ForgetFilter;
  offset: number;
  limit: 50;
  total: number;
  counts: Record<string, number>;
  providers: string[];
  scan_required: boolean;
  items: { source: string; subject: string; kind: string }[];
}
/** A retained preview is bound to its exact filter, source/account and engine revision before consent. */
export function parseForgetPreview(
  raw: unknown,
  filter: ForgetFilter,
  offset: number,
): ForgetPreview {
  const r = raw as ForgetPreview;
  const text = (s: unknown): s is string => typeof s === "string" && s.length <= 32768;
  if (
    !r ||
    r.version !== 1 ||
    !text(r.revision) ||
    !/^[a-f0-9]{16}$/.test(r.revision) ||
    r.filter?.kind !== filter.kind ||
    (r.filter.source !== (filter.source ?? null) && r.filter.source !== filter.source) ||
    r.filter.pending !== filter.pending ||
    r.offset !== offset ||
    r.limit !== 50 ||
    !Number.isSafeInteger(r.total) ||
    r.total < 0 ||
    typeof r.scan_required !== "boolean" ||
    !r.counts ||
    Object.entries(r.counts).some(
      ([k, n]) =>
        !["source", "review", "credit_exclusion", "analysis"].includes(k) ||
        !Number.isSafeInteger(n) ||
        n < 0,
    ) ||
    Object.values(r.counts).reduce((s, n) => s + n, 0) !== r.total ||
    !Array.isArray(r.providers) ||
    r.providers.some((s) => !text(s)) ||
    !Array.isArray(r.items) ||
    r.items.length !== Math.min(50, Math.max(0, r.total - offset)) ||
    r.items.some(
      (i) =>
        !i ||
        !text(i.source) ||
        !text(i.subject) ||
        !["source", "review", "credit_exclusion", "analysis"].includes(i.kind),
    )
  )
    throw Error(t("Aperçu de suppression Aède invalide."));
  return { ...r, filter };
}
