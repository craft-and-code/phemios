import { mkdirSync, copyFileSync, chmodSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  prepareAudioSource,
  resolveBuildSource,
  runCommand,
  selectedSource,
} from "./audio-source.mjs";
import { prepareDevelopmentAudioSource } from "./development-audio-source.mjs";
import { requireEngineVersions } from "./engine-policy.mjs";

/** The embedded executable and client PCM primitives come from one exact selected source. */
export async function prepareEngine({
  root = resolve(import.meta.dirname, ".."),
  env = process.env,
  run = runCommand,
  prepare = prepareAudioSource,
  development = false,
  prepareDevelopment = prepareDevelopmentAudioSource,
} = {}) {
  if (env.PHEMIOS_AEDE_BINARY || env.PHEMIOS_AEDE_SOURCE)
    throw new Error(
      "Remove PHEMIOS_AEDE_BINARY/PHEMIOS_AEDE_SOURCE: automatic builds require the selected Aède source.",
    );
  const rawAppKey = env.PHEMIOS_ACOUSTID_APP_KEY ?? "";
  const appKey = rawAppKey.trim();
  if (Buffer.byteLength(rawAppKey) > 1024 || /\p{Cc}/u.test(rawAppKey))
    throw new Error("PHEMIOS_ACOUSTID_APP_KEY is invalid.");
  if (env.PHEMIOS_REQUIRE_ACOUSTID_APP_KEY === "1" && !appKey)
    throw new Error("Configure the PHEMIOS_ACOUSTID_APP_KEY release variable.");

  const release = env.AEDE_AUDIO_RELEASE
    ? selectedSource(JSON.parse(env.AEDE_AUDIO_RELEASE))
    : undefined;
  if (development && release)
    throw new Error("A development pin cannot also select a build source.");
  const selected = development
    ? await prepareDevelopment({ root, run, env })
    : await prepare({ root, release: release ?? resolveBuildSource(root), engine: true, run });
  const execute = (command, args, cwd, timeout) =>
    run(command, args, cwd, selected.environment ?? {}, timeout);
  const triple = execute("rustc", ["-vV"], root)
    .split("\n")
    .find((line) => line.startsWith("host: "))
    ?.slice(6);
  if (!triple) throw new Error("Rust host target is unavailable.");
  const extension = process.platform === "win32" ? ".exe" : "";
  // A host sidecar must not reuse an old binary when Cargo configuration redirects artifacts.
  const target = join(selected.source, "target");
  run(
    "cargo",
    [
      "build",
      "--release",
      "--locked",
      "--offline",
      "--target",
      triple,
      "--target-dir",
      target,
      "-p",
      "aede-cli",
      "--features",
      "experimental-ac3",
    ],
    selected.source,
    { ...selected.environment, AEDE_ACOUSTID_DEFAULT_APP_KEY: appKey },
    // A cold optimized build can take more than ten minutes on hosted runners.
    30 * 60_000,
  );
  const binary = join(target, triple, "release", `aede${extension}`);
  const versions = JSON.parse(execute(binary, ["--version", "--json"], root));
  if (appKey && versions.acoustid_default_app_key !== true)
    throw new Error("The selected Aède engine did not embed an AcoustID application key.");
  if (versions.aede !== selected.version)
    throw new Error("The embedded engine does not match the selected Aède version.");
  requireEngineVersions(
    versions,
    JSON.parse(readFileSync(join(root, "engines.required.json"), "utf8")),
  );
  const folder = join(root, "src-tauri", "binaries");
  mkdirSync(folder, { recursive: true });
  const output = join(folder, `phemios-aede-${triple}${extension}`);
  copyFileSync(binary, output);
  writeFileSync(
    join(folder, "versions.json"),
    JSON.stringify({
      aede: versions.aede,
      flaccompagnon: versions.flaccompagnon,
      audio_revision: selected.revision,
      ...(selected.development
        ? { local_working_tree: selected.source, local_changes: Boolean(selected.dirty) }
        : {}),
    }),
  );
  if (process.platform !== "win32") chmodSync(output, 0o755);
  console.log(
    `[Phémios] ${selected.development ? `Development Aède ${selected.revision}${selected.dirty ? " (local changes)" : ""}` : `Aède ${selected.tag ?? selected.version} / ${selected.revision}`} prepared for ${triple}.`,
  );
  return selected;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 2) throw new Error("Usage: node scripts/prepare-engine.mjs");
    await prepareEngine();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
