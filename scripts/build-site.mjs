import { cp, rm, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { generateSite } from "./site-content.mjs";
import { checkSite } from "./check-site.mjs";
const root = path.resolve(import.meta.dirname, ".."),
  output = path.join(root, "dist-site");
const args = process.argv.slice(2);
if (new Set(args).size !== args.length || args.some((arg) => !["--reuse-technical"].includes(arg)))
  throw Error("Use build-site.mjs [--reuse-technical]");
if (!args.includes("--reuse-technical")) {
  for (const [program, argv] of [
    [process.execPath, ["scripts/typescript-docs.mjs"]],
    [process.execPath, ["scripts/component-explorer.mjs", "build"]],
    ["cargo", ["doc", "--workspace", "--no-deps", "--locked", "--offline"]],
  ]) {
    const result = spawnSync(program, argv, {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, RUSTDOCFLAGS: "-D warnings" },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(`Technical documentation failed: ${program}`);
  }
}
const metadata = spawnSync(
  "cargo",
  ["metadata", "--no-deps", "--format-version", "1", "--locked", "--offline"],
  { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
);
if (metadata.error) throw metadata.error;
if (metadata.status !== 0) throw Error("Could not locate Cargo's documentation directory.");
const target = JSON.parse(metadata.stdout).target_directory;
const copies = [
  [path.join(root, "dist-docs/components"), "components"],
  [path.join(target, "doc"), "rust"],
  [path.join(root, "dist-docs/frontend"), "typescript"],
];
for (const [source] of copies) await access(source);
await rm(output, { recursive: true, force: true });
await generateSite(root, output);
for (const [source, destination] of copies)
  await cp(source, path.join(output, destination), { recursive: true });
await checkSite(output);
console.log(`Phémios website, bilingual manual, Rustdoc and Storybook: ${output}`);
