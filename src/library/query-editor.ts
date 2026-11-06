import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import type { CollectionSummary } from "./collection-content";
export type RuleNode =
  | { kind: "all" }
  | { kind: "and" | "or"; children: RuleNode[] }
  | { kind: "not"; child: RuleNode }
  | { kind: "term"; field: string; operator: string; value?: string; low?: string; high?: string }
  | { kind: "browse"; filters: Record<string, unknown>; criteria?: RuleNode | null };
export interface RuleDocument {
  version: 1;
  root: RuleNode;
}
export interface RuleProjection {
  expression: string;
  document: RuleDocument;
  fields: { name: string; operators: string[] }[];
  browse_views: string[];
}
export interface CollectionSearchTarget {
  row: CollectionSummary;
  name: string;
  source: SourceId;
  owner: AccountSession;
}
function node(value: unknown, depth = 0, count = { remaining: 256 }): value is RuleNode {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    depth > 32 ||
    --count.remaining < 0
  )
    return false;
  const n = value as Record<string, unknown>;
  switch (n.kind) {
    case "all":
      return true;
    case "and":
    case "or":
      return (
        Array.isArray(n.children) &&
        n.children.length > 0 &&
        n.children.every((c) => node(c, depth + 1, count))
      );
    case "not":
      return node(n.child, depth + 1, count);
    case "term":
      return (
        typeof n.field === "string" &&
        typeof n.operator === "string" &&
        [n.value, n.low, n.high].every((v) => v === undefined || typeof v === "string")
      );
    case "browse":
      return (
        depth === 0 &&
        !!n.filters &&
        typeof n.filters === "object" &&
        !Array.isArray(n.filters) &&
        (n.criteria == null || node(n.criteria, depth + 1, count))
      );
    default:
      return false;
  }
}
/** Admit the engine's visual rule document without implementing its query grammar. */
export function parseRuleProjection(value: unknown): RuleProjection {
  const r = value as Partial<RuleProjection> | null;
  if (
    !r ||
    typeof r.expression !== "string" ||
    !r.expression ||
    r.document?.version !== 1 ||
    !node(r.document.root) ||
    !Array.isArray(r.fields) ||
    !r.fields.every(
      (f) =>
        f !== null &&
        typeof f === "object" &&
        typeof f.name === "string" &&
        Array.isArray(f.operators) &&
        f.operators.every((o) => typeof o === "string"),
    ) ||
    !Array.isArray(r.browse_views) ||
    !r.browse_views.every((v) => typeof v === "string")
  )
    throw new Error(t("Règle graphique Aède invalide."));
  return r as RuleProjection;
}
/** Explicit owner-bound projection/compilation. Aède owns all validation and semantics. */
export async function projectRule(
  input: { expression: string } | { document: RuleDocument },
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  if (!current()) return;
  const status = await requestAede<{ capabilities?: unknown }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return;
  if (!Array.isArray(status?.capabilities) || !status.capabilities.includes("query_editor_v1"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour modifier graphiquement les règles."),
    );
  const response = await requestAede("/api/me/v1/search/editor", {}, "POST", input, source, owner);
  if (!current()) return;
  return parseRuleProjection(response);
}
