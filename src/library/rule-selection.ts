import type { RuleNode } from "./query-editor";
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
