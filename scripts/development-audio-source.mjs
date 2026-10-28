// Development uses the workspace's exact reviewed revision, including unpublished local commits.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { repository, pinnedManifest, runCommand } from "./audio-source.mjs";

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

/** Resolve dependencies only. The caller separately builds the engine from this same immutable source. */
export function prepareDevelopmentAudioSource({ root, run = runCommand, env = process.env }) {
  const manifest = readFileSync(join(root, "Cargo.toml"), "utf8");
  const revision = manifest.match(/^aede-audio\s*=\s*\{[^\n}]*\brev\s*=\s*"([0-9a-f]{40})"/m)?.[1];
  if (!revision) throw new Error("Development needs the workspace's full Aède revision.");
  pinnedManifest(manifest, revision);
  const beforeLock = readFileSync(join(root, "Cargo.lock"), "utf8");
  if (!beforeLock.includes(`#${revision}"`))
    throw new Error("The workspace audio revision and Cargo.lock disagree.");
  const environment = localMirrors(root, env);
  const metadata = () =>
    JSON.parse(
      run("cargo", ["metadata", "--format-version=1", "--locked", "--offline"], root, environment),
    );
  let resolved;
  try {
    resolved = metadata();
  } catch {
    run("cargo", ["fetch", "--locked"], root, environment);
    resolved = metadata();
  }
  const audio = resolved.packages?.filter((p) => p.name === "aede-audio");
  if (audio?.length !== 1 || audio[0].source !== `git+${repository}?rev=${revision}#${revision}`)
    throw new Error("Cargo did not resolve the exact workspace audio revision.");
  const source = dirname(dirname(dirname(audio[0].manifest_path)));
  if (run("git", ["rev-parse", "HEAD"], source) !== revision)
    throw new Error("The development audio checkout does not match its pin.");
  const changes = run("git", ["status", "--porcelain", "--untracked-files=normal"], source);
  if (changes.split("\n").some((line) => line && line !== "?? .cargo-ok"))
    throw new Error("The cached development audio source has local modifications.");
  const version = readFileSync(join(source, "Cargo.toml"), "utf8").match(
    /^version\s*=\s*"([^"]+)"/m,
  )?.[1];
  if (!version || !/^\d+\.\d+\.\d+$/.test(version))
    throw new Error("The development engine version is unavailable.");
  run("cargo", ["fetch", "--locked"], source, environment);
  if (
    readFileSync(join(root, "Cargo.toml"), "utf8") !== manifest ||
    readFileSync(join(root, "Cargo.lock"), "utf8") !== beforeLock
  )
    throw new Error("Development preparation changed the workspace manifests.");
  return { source, version, revision, development: true, environment };
}
