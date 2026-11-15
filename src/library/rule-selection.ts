import type { RuleNode } from "./query-editor";
import { engineReference, type SourceId } from "./sources";

/** Snapshot exact track references; repeated queue occurrences represent one search criterion. */
export function trackReferenceRule(references: readonly string[], source: SourceId) {
  return {
    kind: "or" as const,
    children: [...new Set(references.map((reference) => engineReference(reference, source)))].map(
      (value) => ({ kind: "term" as const, field: "ref", operator: "is", value }),
    ),
  };
}

/** Tree composition only: Aède validates and evaluates the resulting document. */
export function appendRuleSelection(
  root: RuleNode,
  rows: readonly RuleNode[],
  exclude: boolean,
): RuleNode {
  const union: RuleNode = { kind: "or", children: [...rows] };
  const next: RuleNode = exclude ? { kind: "not", child: union } : union;
  const join = (previous: RuleNode | null | undefined): RuleNode =>
    !previous || previous.kind === "all" ? next : { kind: "and", children: [previous, next] };
  return root.kind === "browse" ? { ...root, criteria: join(root.criteria) } : join(root);
}
