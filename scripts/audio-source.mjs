// Build-time stable-source selection. Runtime playback never performs this update.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const repository = "https://github.com/craft-and-code/aede";
// Cargo ignores a dependency workspace's patches; native development must own these overrides.
export const developmentAudioPatch = `
# Native development: keep transitive analysis audio on the same local SDK.
[patch."${repository}"]
aede-audio = { path = "../aede/crates/aede-audio" }
aede-dsp = { path = "../aede/crates/aede-dsp" }
`;
const latest = "https://api.github.com/repos/craft-and-code/aede/releases/latest";
const sha = /^[0-9a-f]{40}$/;
const tag = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const shared = ["aede-audio", "aede-autoeq", "aede-devices", "aede-mcp"];

const reviewedPath = (revision) => `.audio-source/aede-${revision}`;

function reviewedAudioPatch(revision) {
  return developmentAudioPatch
    .replace(
      "# Native development: keep transitive analysis audio on the same local SDK.",
      "# Keep transitive analysis on the same reviewed Aède checkout.",
    )
    .replaceAll("../aede", reviewedPath(revision));
}

/** Execute argument arrays without a shell; subprocess output never selects another source. */
export function runCommand(command, args, cwd, environment = {}, timeout = 600_000) {
  const result = spawnSync(command, args, {
    cwd,
    env: { ...process.env, ...environment },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    timeout,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const reason = result.error?.code ?? result.signal ?? `exit status ${result.status}`;
    throw new Error(`${command} failed during stable audio preparation (${reason}).`);
  }
  return result.stdout.trim();
}

/** Only an actually published stable release may advance a build's source. */
export function stableRelease(value) {
  if (
    !value ||
    value.draft !== false ||
    value.prerelease !== false ||
    typeof value.tag_name !== "string" ||
    !tag.test(value.tag_name) ||
    typeof value.published_at !== "string" ||
    !Number.isFinite(Date.parse(value.published_at))
  )
    throw new Error("The latest Aède release must be published, stable and version-tagged.");
  return { tag: value.tag_name, version: value.tag_name.replace(/^v/, "") };
}

/** A workflow resolves once, then passes this exact selection to every platform. */
export function selectedRelease(value) {
  if (
    !value ||
    typeof value.tag !== "string" ||
    !tag.test(value.tag) ||
    value.version !== value.tag.replace(/^v/, "") ||
    typeof value.revision !== "string" ||
    !sha.test(value.revision)
  )
    throw new Error("Invalid stable audio release selection.");
  return { tag: value.tag, version: value.version, revision: value.revision };
}

export function selectedSource(value) {
  if (value?.kind !== "revision") return selectedRelease(value);
  if (
    typeof value.version !== "string" ||
    !tag.test(`v${value.version}`) ||
    typeof value.revision !== "string" ||
    !sha.test(value.revision)
  )
    throw new Error("Invalid reviewed Aède build revision.");
  return { kind: "revision", version: value.version, revision: value.revision };
}

/** Use the source reviewed with this Phémios revision for hosted and local builds. */
export function resolveBuildSource(root) {
  const path =
    root instanceof URL ? new URL("aede-source.json", root) : join(root, "aede-source.json");
  const selection = selectedSource(JSON.parse(readFileSync(path, "utf8")));
  if (selection.kind !== "revision") throw new Error("The Phémios build pin must name a commit.");
  return selection;
}

/** Query the official release and resolve annotated tags to their commit, never to a branch. */
export async function resolveStableRelease({ fetcher = fetch, run = runCommand } = {}) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "aede-audio-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetcher(latest, { headers, signal: AbortSignal.timeout(15_000) });
  if (!response.ok)
    throw new Error(`Cannot verify the latest stable Aède release (HTTP ${response.status}).`);
  const release = stableRelease(await response.json());
  const reference = `refs/tags/${release.tag}`;
  const lines = run("git", ["ls-remote", "--", repository, reference, `${reference}^{}`])
    .split("\n")
    .filter(Boolean)
    .map((line) => line.trim().split(/\s+/));
  if (
    lines.some(([id, ref]) => !sha.test(id ?? "") || ![reference, `${reference}^{}`].includes(ref))
  )
    throw new Error("GitHub returned an invalid release tag identity.");
  const matches = (ref) => lines.filter((entry) => entry[1] === ref);
  if (matches(reference).length !== 1 || matches(`${reference}^{}`).length > 1)
    throw new Error("The published Aède release tag is missing or ambiguous.");
  const revision = (matches(`${reference}^{}`)[0] ?? matches(reference)[0])[0];
  return selectedRelease({ ...release, revision });
}

function atomicWrite(path, value) {
  const temporary = `${path}.audio-${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, value, { flag: "wx" });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function matchesFile(path, value) {
  try {
    return readFileSync(path, "utf8") === value;
  } catch {
    return false;
  }
}

export function validateSource(source, release, run = runCommand) {
  if (
    run("git", ["rev-parse", "HEAD"], source) !== release.revision ||
    run("git", ["status", "--porcelain", "--untracked-files=normal"], source)
  )
    throw new Error("The cached Aède source changed; remove that cache before rebuilding.");
  const required =
    release.kind === "revision" ? [...shared, "aede-dsp", "aede-cli"] : ["aede-audio", "aede-dsp"];
  for (const name of required)
    if (!existsSync(join(source, "crates", name, "Cargo.toml")))
      throw new Error(
        release.kind === "revision"
          ? `Reviewed Aède revision ${release.revision} is missing ${name}.`
          : `Aède ${release.tag} does not contain the shared audio foundation. Publish the next stable Aède release first.`,
      );
  const manifest = readFileSync(join(source, "Cargo.toml"), "utf8");
  if (manifest.match(/^version\s*=\s*"([^"]+)"/m)?.[1] !== release.version)
    throw new Error("The selected Aède version and source version disagree.");
}

function acquireSource(cache, release, run) {
  const source = join(cache, `aede-${release.revision}`);
  if (!existsSync(source)) {
    const temporary = mkdtempSync(join(cache, "checkout-"));
    try {
      run("git", ["init", "--quiet"], temporary);
      run(
        "git",
        [
          "fetch",
          "--quiet",
          "--depth=1",
          "--no-tags",
          "--",
          repository,
          release.kind === "revision" ? release.revision : `refs/tags/${release.tag}`,
        ],
        temporary,
      );
      if (run("git", ["rev-parse", "FETCH_HEAD^{commit}"], temporary) !== release.revision)
        throw new Error(
          release.kind === "revision"
            ? "The fetched Aède checkout does not match the reviewed commit."
            : "The Aède release tag moved after selection; restart the build.",
        );
      run("git", ["checkout", "--quiet", "--detach", release.revision], temporary);
      validateSource(temporary, release, run);
      renameSync(temporary, source);
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }
  validateSource(source, release, run);
  return source;
}

/** Keep a full SHA in Cargo for the selected build; unrelated dependencies remain locked. */
export function pinnedManifest(manifest, revision, { reviewed = false } = {}) {
  if (!sha.test(revision)) throw new Error("Audio source needs a full commit SHA.");
  manifest = manifest.replaceAll("\r\n", "\n").replace(developmentAudioPatch, "");
  const previous = manifest.match(
    /^aede-audio\s*=\s*\{[^\n}]*path = "\.audio-source\/aede-([0-9a-f]{40})\/crates\/aede-audio"/m,
  )?.[1];
  if (previous) manifest = manifest.replace(reviewedAudioPatch(previous), "");
  for (const name of shared) {
    const declarations = [
      ...manifest.matchAll(new RegExp(`^${name}\\s*=\\s*\\{[^\\n}]+\\}`, "gm")),
    ];
    if (!declarations.length && name !== "aede-audio") continue;
    if (declarations.length !== 1) throw new Error(`Declare one shared ${name} dependency.`);
    const declaration = declarations[0][0];
    const git =
      declaration.includes(`git = "${repository}"`) &&
      /\brev\s*=\s*"[0-9a-f]{40}"/.test(declaration) &&
      !/\b(?:path|branch|tag)\s*=/.test(declaration);
    const local =
      (declaration.includes(`path = "../aede/crates/${name}"`) ||
        (previous && declaration.includes(`path = "${reviewedPath(previous)}/crates/${name}"`))) &&
      !/\b(?:git|rev|branch|tag)\s*=/.test(declaration);
    if (!git && !local) throw new Error(`Invalid shared ${name} source.`);
    const source = reviewed
      ? `path = "${reviewedPath(revision)}/crates/${name}"`
      : `git = "${repository}", rev = "${revision}"`;
    const updated = git
      ? declaration
          .replace(/\bgit = "[^"]+"\s*,\s*|,\s*\bgit = "[^"]+"/, "")
          .replace(/\brev\s*=\s*"[0-9a-f]{40}"/, source)
      : declaration.replace(/\bpath\s*=\s*"[^"]+"/, source);
    manifest = manifest.replace(declaration, updated);
  }
  return reviewed ? manifest + reviewedAudioPatch(revision) : manifest;
}

/** Prepare dependencies only, never compile an App. Failure cannot silently retain an older source. */
export async function prepareAudioSource({
  root,
  release,
  engine = false,
  fetcher = fetch,
  run = runCommand,
  log = console.log,
}) {
  const chosen = release ? selectedSource(release) : await resolveStableRelease({ fetcher, run });
  const reviewed = chosen.kind === "revision";
  const cache = join(root, ".audio-source");
  mkdirSync(cache, { recursive: true });
  const lock = join(cache, "prepare.lock");
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "Another audio preparation is active. If it was interrupted, remove .audio-source/prepare.lock before retrying.",
      );
    throw error;
  }
  try {
    const source = acquireSource(cache, chosen, run);
    const manifestPath = join(root, "Cargo.toml"),
      lockPath = join(root, "Cargo.lock");
    const before = readFileSync(manifestPath, "utf8"),
      beforeLock = readFileSync(lockPath, "utf8");
    const updated = pinnedManifest(before, chosen.revision, { reviewed });
    let preparedLock = beforeLock;
    try {
      if (updated !== before) atomicWrite(manifestPath, updated);
      // Cargo records no source path for local crates. A different checkout
      // can add or remove crates even with identical Aède and FlacCompagnon versions.
      const changedPath =
        updated !== before && /^aede-audio\s*=\s*\{[^\n}]*\bpath\s*=/m.test(before);
      if (
        reviewed
          ? changedPath || beforeLock.includes(`git+${repository}?`)
          : updated !== before || !beforeLock.includes(`#${chosen.revision}"`)
      ) {
        run("cargo", ["update", "--workspace"], root);
        preparedLock = readFileSync(lockPath, "utf8");
      }
      if (!matchesFile(manifestPath, updated))
        throw new Error("Manifest changed during preparation.");
      run("cargo", ["fetch", "--locked"], root);
      if (reviewed) {
        const { packages } = JSON.parse(
          run("cargo", ["metadata", "--format-version=1", "--locked", "--offline"], root),
        );
        for (const name of [...shared, "aede-dsp"]) {
          const matches = packages.filter((entry) => entry.name === name);
          if (
            matches.length !== 1 ||
            matches[0].source !== null ||
            resolve(matches[0].manifest_path) !== join(source, "crates", name, "Cargo.toml")
          )
            throw new Error(`Cargo did not resolve ${name} from the reviewed Aède checkout.`);
        }
      }
      if (engine) run("cargo", ["fetch", "--locked"], source);
      if (!matchesFile(manifestPath, updated) || !matchesFile(lockPath, preparedLock))
        throw new Error("Build manifests changed during preparation.");
    } catch (error) {
      if (!matchesFile(manifestPath, updated) || !matchesFile(lockPath, preparedLock))
        throw new Error(
          "Audio preparation failed while build manifests changed concurrently; edits were left untouched. Review them before retrying.",
          { cause: error },
        );
      atomicWrite(manifestPath, before);
      atomicWrite(lockPath, beforeLock);
      throw error;
    }
    atomicWrite(join(cache, "selection.json"), JSON.stringify(chosen, null, 2) + "\n");
    log(
      `[audio] Aède ${chosen.tag ?? chosen.version} / ${chosen.revision} (${reviewed ? "reviewed build pin" : "published stable release"}).`,
    );
    return { ...chosen, source };
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const root = resolve(import.meta.dirname, "..");
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === "--resolve") {
      const release = resolveBuildSource(root);
      console.log(JSON.stringify(release));
      if (process.env.GITHUB_OUTPUT)
        appendFileSync(
          process.env.GITHUB_OUTPUT,
          `release=${JSON.stringify(release)}\nrevision=${release.revision}\n`,
        );
    } else if (args.length === 0) {
      const release = process.env.AEDE_AUDIO_RELEASE
        ? selectedSource(JSON.parse(process.env.AEDE_AUDIO_RELEASE))
        : resolveBuildSource(root);
      await prepareAudioSource({
        root,
        release,
        engine: JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name === "phemios",
      });
    } else throw new Error("Usage: node scripts/audio-source.mjs [--resolve]");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
