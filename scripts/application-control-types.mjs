import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."),
  destination = path.join(root, "src/library/application-command.ts");
const command = spawnSync(
  "cargo",
  [
    "run",
    "--offline",
    "--quiet",
    "--manifest-path",
    path.resolve(root, "../aede/crates/aede-mcp/Cargo.toml"),
    "--no-default-features",
    "--features",
    "schema",
    "--example",
    "application_schema",
  ],
  {
    encoding: "utf8",
    env: {
      ...process.env,
      CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? "/tmp/aede-mcp-schema",
    },
  },
);
if (command.error || command.status !== 0)
  throw Error(command.stderr || "MCP schema generation failed");
const schema = JSON.parse(command.stdout);
function type(node) {
  if (node === true) return "unknown";
  if (node === false) return "never";
  if (node.$ref) return node.$ref.split("/").at(-1);
  if (Object.hasOwn(node, "const")) return JSON.stringify(node.const);
  if (node.enum) return node.enum.map((value) => JSON.stringify(value)).join(" | ");
  if (node.oneOf || node.anyOf) return (node.oneOf ?? node.anyOf).map(type).join(" | ");
  if (Array.isArray(node.type))
    return node.type.map((value) => type({ ...node, type: value })).join(" | ");
  if (node.type === "null") return "null";
  if (node.type === "integer" || node.type === "number") return "number";
  if (node.type === "string" || node.type === "boolean") return node.type;
  if (node.type === "array") return `Array<${type(node.items ?? true)}>`;
  if (node.type === "object" && node.properties)
    return `{ ${Object.entries(node.properties)
      .map(
        ([name, value]) =>
          `${JSON.stringify(name)}${node.required?.includes(name) ? "" : "?"}: ${type(value)};`,
      )
      .join(" ")} }`;
  return "unknown";
}
let result = "// Generated from aede-mcp's shared contract. Run npm run mcp:types.\n";
for (const [name, node] of Object.entries(schema.$defs ?? {}))
  result += `export type ${name} = ${type(node)};\n`;
result += `export type ApplicationCommand = ${type(schema)};\n`;
// Use the existing formatter to make generated output stable and reviewable.
const prettier = await import("prettier");
result = await prettier.format(result, {
  ...(await prettier.resolveConfig(destination)),
  filepath: destination,
});
if (process.argv.includes("--check")) {
  if ((await readFile(destination, "utf8")) !== result)
    throw Error("Regenerate Phémios MCP types with npm run mcp:types");
} else await writeFile(destination, result);
