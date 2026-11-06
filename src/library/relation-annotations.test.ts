import { expect, it } from "vitest";
import { parseRelationAnnotationIndex } from "./relation-annotations";

const row = {
  id: "0123456789abcdef",
  kind: "credit:producer",
  provenance: "musicbrainz",
  began: null,
  ended: null,
  from: { reference: "artist:@phemios/local/camille", title: "Camille Laurent" },
  to: { reference: "recording:@phemios/local/maree", title: "Marée haute" },
  available: false,
  annotation: { note: "Vérifier le livret.", tags: ["Studio"] },
};

it("retains a saved unavailable relationship and rejects mismatched source or unsaved rows", () => {
  const page = { reference: null, offset: 0, limit: 50, total: 1, items: [row] };
  expect(parseRelationAnnotationIndex(page, "local", 0).items).toEqual([row]);
  expect(() => parseRelationAnnotationIndex(page, "server", 0)).toThrow();
  expect(() =>
    parseRelationAnnotationIndex({ ...page, items: [{ ...row, annotation: null }] }, "local", 0),
  ).toThrow();
  expect(() => parseRelationAnnotationIndex(page, "local", 50)).toThrow();
});
