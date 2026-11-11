import { expect, it } from "vitest";
import { appendRuleSelection } from "./rule-selection";
import { engineReference } from "./sources";
import type { RuleNode } from "./query-editor";
it("keeps browsing filters at the root while adding exclusions to their criteria", () => {
  const member: RuleNode = { kind: "term", field: "member", operator: "is", value: "release:/one" };
  const original: RuleNode = {
    kind: "browse",
    filters: { view: "albums", years: [1990, 2000] },
    criteria: { kind: "term", field: "year", operator: "gte", value: "1990" },
  };
  const next = appendRuleSelection(original, [member], true);
  expect(next).toEqual({
    ...original,
    criteria: {
      kind: "and",
      children: [original.criteria, { kind: "not", child: { kind: "or", children: [member] } }],
    },
  });
  expect(original.criteria?.kind).toBe("term");
});
it("unwraps only the selected source and preserves literal engine keys", () => {
  expect(engineReference("release:@phemios/local/Artist/Album", "local")).toBe(
    "release:Artist/Album",
  );
  expect(() => engineReference("release:@phemios/server/Artist/Album", "local")).toThrow();
  expect(engineReference("track:/music/a.flac", "server")).toBe("track:/music/a.flac");
});
