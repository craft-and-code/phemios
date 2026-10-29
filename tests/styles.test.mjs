import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

function unresolvedProperties(sources) {
  const declared = new Set(
    sources.flatMap((source) =>
      [...source.matchAll(/(--[\w-]+)["']?\s*:/g)].map((match) => match[1]),
    ),
  );
  return [
    ...new Set(
      sources.flatMap((source) =>
        [...source.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)]
          // An optional placement token with an explicit fallback is valid CSS.
          .filter((match) => match[2] !== "," && !declared.has(match[1]))
          .map((match) => match[1]),
      ),
    ),
  ];
}

// An undefined custom property without a fallback silently drops a WebView paint declaration.
test("stylesheet variables resolve to theme or component declarations", async () => {
  const roots = [new URL("../src/", import.meta.url), new URL("../packages/ui/", import.meta.url)];
  const sources = (
    await Promise.all(
      roots.map(async (root) => {
        const names = (await readdir(root, { recursive: true })).filter((name) =>
          /\.(css|tsx)$/.test(name),
        );
        return Promise.all(names.map((name) => readFile(new URL(name, root), "utf8")));
      }),
    )
  ).flat();
  assert.deepEqual(
    unresolvedProperties(sources),
    [],
    "UI colours must not fall back to invisible SVG defaults",
  );
});

test("optional CSS placement tokens accept fallbacks but still reject unresolved nested colours", () => {
  assert.deepEqual(
    unresolvedProperties([
      ".control { width: var(--optional-size, 20px); color: var(--optional-ink, var(--missing-ink)); }",
    ]),
    ["--missing-ink"],
  );
});
