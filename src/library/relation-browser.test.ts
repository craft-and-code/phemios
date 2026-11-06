import { expect, it } from "vitest";
import { parseRoute } from "../navigation/routes";
import {
  groupRelationEdges,
  parseRelationBrowser,
  relationDetailLink,
  relationsLink,
} from "./relation-browser";

it("keeps reasons separate and requires same-library proof on an exact starting entity", () => {
  const reference = "artist:@phemios/local/les brumes";
  const proof = {
    reference: "track:@phemios/local//album/track.flac",
    title: "Aube",
    detail: "Album",
  };
  const edge = {
    reference: "artist:@phemios/local/camille",
    title: "Camille",
    reason: "collaborators",
    detail: "",
    source: null,
    evidence: [proof],
  };
  const raw = {
    reference,
    title: "Les brumes",
    truncated: false,
    items: [edge, { ...edge, reason: "members" }],
  };
  const parsed = parseRelationBrowser(raw, reference);
  expect(groupRelationEdges(parsed.items).map(([key]) => key)).toEqual([
    "collaborators",
    "members",
  ]);
  expect(parsed.items[0]?.evidence).toEqual([proof]);
  expect(() => parseRelationBrowser(raw, "artist:@phemios/local/another")).toThrow();
  expect(() =>
    parseRelationBrowser(
      {
        ...raw,
        items: [{ ...edge, evidence: [{ ...proof, reference: "track:foreign" }] }],
      },
      reference,
    ),
  ).toThrow();
  expect(parseRoute(relationsLink(proof.reference))).toEqual({
    kind: "section",
    section: "relations",
    relationReference: proof.reference,
  });
  expect(parseRoute("#/relations?ref=artist%3Aa&ref=artist%3Ab")).toEqual({ kind: "not-found" });
  expect(parseRoute(relationsLink("track:cd/123456789abcdef0/1"))).toEqual({ kind: "not-found" });
  expect(relationDetailLink("release_group:test")).toBe("#/release-group/release_group%3Atest");
});
