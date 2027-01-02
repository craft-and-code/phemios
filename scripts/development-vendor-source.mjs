// Local Aède source has the same ownership boundary as its pinned Git dependency.
import { readFile, realpath } from "node:fs/promises";
import { resolve, join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { resolveBuildSource, validateSource } from "./audio-source.mjs";

/** Admit only declared first-party source and unchanged Git-tracked vendored subtrees. */
export async function localDevelopmentPackages(root, metadata) {
  let manifest;
  try {
    manifest = await readFile(join(root, "Cargo.toml"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return new Set();
    throw error;
  }
  const names = ["aede-audio", "aede-autoeq"];
  for (const name of ["aede-devices", "aede-mcp"])
    if (new RegExp(`^${name}\\s*=`, "m").test(manifest)) names.push(name);
  const declares = (directory) =>
    names.every((name) =>
      manifest
        .split("\n")
        .some((line) => line.startsWith(`${name} = { path = "${directory}/crates/${name}"`)),
    );
  let directory = "../aede";
  let reviewed;
  if (!declares(directory)) {
    if (!manifest.includes('path = ".audio-source/aede-')) return new Set();
    reviewed = resolveBuildSource(root);
    directory = `.audio-source/aede-${reviewed.revision}`;
    if (!declares(directory)) return new Set();
  }
  const source = await realpath(resolve(root, directory));
  if (reviewed) validateSource(source, reviewed);
  const allowed = new Set();
  // The audio SDK uses integrity even without the device controller.
  const owned = new Set([
    "aede-audio",
    "aede-autoeq",
    "aede-dsp",
    "aede-integrity",
    "aede-presets",
  ]);
  // Only the device controller brings in aede-core and its shared library crates.
  if (names.includes("aede-devices"))
    for (const name of [
      "aede-accounts",
      "aede-annotations",
      "aede-artwork",
      "aede-backup",
      "aede-browse",
      "aede-catalogue",
      "aede-collections",
      "aede-contents",
      "aede-copy",
      "aede-core",
      "aede-db",
      "aede-devices",
      "aede-discovery",
      "aede-doctor",
      "aede-file-edit",
      "aede-fingerprint",
      "aede-history",
      "aede-http-range",
      "aede-identity",
      "aede-metadata",
      "aede-moods",
      "aede-physical",
      "aede-playlists",
      "aede-preferences",
      "aede-process",
      "aede-query",
      "aede-reconciliation",
      "aede-reset",
      "aede-roots",
      "aede-rules",
      "aede-sources",
      "aede-stats",
    ])
      owned.add(name);
  if (names.includes("aede-mcp")) owned.add("aede-mcp");
  for (const item of metadata.packages.filter((p) => p.source === null)) {
    if (!item.manifest_path) continue;
    let location;
    try {
      location = await realpath(item.manifest_path);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      continue;
    }
    if (owned.has(item.name) && location === join(source, "crates", item.name, "Cargo.toml")) {
      allowed.add(item.id);
      continue;
    }
    const directory = `vendor/${item.name}-${item.version}`;
    if (location !== join(source, directory, "Cargo.toml")) continue;
    if ((await realpath(item.manifest_path)) !== join(source, directory, "Cargo.toml"))
      throw Error("Local Aède vendor source escapes its tree.");
    const tracked = spawnSync(
      "git",
      ["ls-files", "--error-unmatch", "--", `${directory}/Cargo.toml`],
      { cwd: source, encoding: "utf8" },
    );
    const status = spawnSync(
      "git",
      ["status", "--porcelain", "--untracked-files=all", "--", directory],
      { cwd: source, encoding: "utf8" },
    );
    if (tracked.status !== 0 || status.status !== 0 || status.stdout.trim())
      throw Error(`Local Aède vendor source changed: ${relative(source, item.manifest_path)}`);
    allowed.add(item.id);
  }
  return allowed;
}
