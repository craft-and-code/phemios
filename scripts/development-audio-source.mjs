// Development uses the sibling working tree, including uncommitted source changes.
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { repository, pinnedManifest, developmentAudioPatch, runCommand } from "./audio-source.mjs";

/** Scope local Git mirrors to these child processes; global Git settings stay untouched. */
function localMirrors(root, env) {
  const count = Number(env.GIT_CONFIG_COUNT ?? 0);
  if (!Number.isInteger(count) || count < 0 || count > 64)
    throw new Error("Invalid inherited Git configuration count.");
  const mirrors = [
    ["aede", repository],
    ["FlacCompagnon", "https://github.com/craft-and-code/FlacCompagnon"],
  ].filter(([name]) => existsSync(join(resolve(root, "..", name), ".git")));
  const overrides = {
    CARGO_NET_GIT_FETCH_WITH_CLI: "true",
    GIT_CONFIG_COUNT: String(count + mirrors.length),
  };
  for (const [offset, [name, remote]] of mirrors.entries()) {
    overrides[`GIT_CONFIG_KEY_${count + offset}`] = `url.${resolve(root, "..", name)}.insteadOf`;
    overrides[`GIT_CONFIG_VALUE_${count + offset}`] = remote;
  }
  return overrides;
}

/** Resolve the SDK and engine to the same local working tree; never select a GitHub release. */
export function prepareDevelopmentAudioSource({ root, run = runCommand, env = process.env }) {
  const source = resolve(root, "../aede");
  for (const name of ["aede-audio", "aede-dsp", "aede-autoeq", "aede-cli"])
    if (!existsSync(join(source, "crates", name, "Cargo.toml")))
      throw new Error("Native development requires a sibling aede working tree.");
  const revision = run("git", ["rev-parse", "HEAD"], source);
  if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error("Invalid local Aède revision.");
  const dirty = Boolean(run("git", ["status", "--porcelain", "--untracked-files=normal"], source));
  const version = readFileSync(join(source, "Cargo.toml"), "utf8").match(
    /^version\s*=\s*"([^"]+)"/m,
  )?.[1];
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid local Aède version.");
  const environment = localMirrors(root, env);
  const cache = join(root, ".audio-source"),
    lock = join(cache, "prepare.lock");
  mkdirSync(cache, { recursive: true });
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "Another audio preparation is active. If it has stopped, run rmdir .audio-source/prepare.lock before retrying.",
      );
    throw error;
  }
  try {
    const manifestPath = join(root, "Cargo.toml"),
      lockPath = join(root, "Cargo.lock");
    const before = readFileSync(manifestPath, "utf8"),
      beforeLock = readFileSync(lockPath, "utf8");
    // Validate allowed declarations before replacing sources. Release preparation reverses this.
    let manifest = pinnedManifest(before, revision);
    for (const name of ["aede-audio", "aede-autoeq", "aede-devices", "aede-mcp"])
      manifest = manifest.replace(
        new RegExp(`(^${name}\\s*=\\s*\\{)\\s*git = "${repository}", rev = "${revision}"`, "m"),
        `$1 path = "../aede/crates/${name}"`,
      );
    manifest += developmentAudioPatch;
    try {
      writeFileSync(manifestPath, manifest);
      let resolved;
      try {
        resolved = JSON.parse(
          run("cargo", ["metadata", "--format-version=1", "--offline"], root, environment),
        );
      } catch {
        run("cargo", ["fetch"], root, environment);
        resolved = JSON.parse(
          run(
            "cargo",
            ["metadata", "--format-version=1", "--locked", "--offline"],
            root,
            environment,
          ),
        );
      }
      for (const name of ["aede-audio", "aede-autoeq", "aede-devices", "aede-mcp"]) {
        if (!new RegExp(`^${name}\\s*=`, "m").test(manifest)) continue;
        const packages = resolved.packages?.filter((p) => p.name === name);
        if (
          packages?.length !== 1 ||
          packages[0].source !== null ||
          resolve(packages[0].manifest_path) !== join(source, "crates", name, "Cargo.toml")
        )
          throw new Error(`Cargo did not resolve ${name} from the local working tree.`);
      }
      run("cargo", ["fetch", "--locked"], source, environment);
      if (readFileSync(manifestPath, "utf8") !== manifest)
        throw new Error("Development manifest changed concurrently.");
    } catch (error) {
      if (readFileSync(manifestPath, "utf8") === manifest) {
        writeFileSync(manifestPath, before);
        writeFileSync(lockPath, beforeLock);
      }
      throw error;
    }
  } finally {
    rmdirSync(lock);
  }
  return { source, version, revision, dirty, development: true, environment };
}
