import { expect, it } from "vitest";
import { parseRoute } from "../navigation/routes";
import { collectionSearchHash, collectionSearchInput, validSearchInput } from "./search-input";

const copied =
  '"mode":"alphabet","years":[1969,2026],"alphabet":[20,20],"includeUnknownYear":true,"query":"","view":"albums"';
const expression = `browse-v1:{${copied}}`;

it("recognizes the copied collection without changing its year or alphabet criteria", () => {
  for (const value of [copied, `{${copied}}`, expression]) {
    expect(collectionSearchInput(value)).toEqual({ query: expression, kind: "albums" });
    expect(validSearchInput(value)).toBe(true);
  }
  expect(collectionSearchInput("radio jazz")).toBeUndefined();
  expect(collectionSearchInput("browse-v1:{bad")?.query).toBe("browse-v1:{bad");
});
it("takes the original engine into search with any intelligent rule", () => {
  expect(parseRoute(collectionSearchHash(expression, "local"))).toMatchObject({
    kind: "section",
    section: "search",
    query: expression,
    searchSource: "local",
  });
  expect(parseRoute(collectionSearchHash("genre:jazz", "server"))).toMatchObject({
    kind: "section",
    section: "search",
    query: "aede:genre:jazz",
    searchSource: "server",
  });
  expect(parseRoute("#/search?q=hello&source=server")).toEqual({ kind: "not-found" });
});
