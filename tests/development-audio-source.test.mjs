import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareDevelopmentAudioSource } from "../scripts/development-audio-source.mjs";
import { prepareEngine } from "../scripts/prepare-engine.mjs";
import { repository, runCommand } from "../scripts/audio-source.mjs";
const revision = "a".repeat(40);
function fixture(work) {
  const parent = mkdtempSync(join(tmpdir(), "phemios-development-source-")),
    root = join(parent, "phemios"),
    source = join(parent, "aede");
  mkdirSync(root);
  mkdirSync(source);
  for (const name of ["aede-audio", "aede-autoeq", "aede-cli"]) {
    mkdirSync(join(source, "crates", name), { recursive: true });
    writeFileSync(join(source, "crates", name, "Cargo.toml"), "[package]\n");
  }
  const manifest = `[workspace.dependencies]\naede-audio = { git = "${repository}", rev = "${revision}", default-features = false }\n`;
  writeFileSync(join(root, "Cargo.toml"), manifest);
  writeFileSync(
    join(root, "Cargo.lock"),
    `source = "git+${repository}?rev=${revision}#${revision}"\n`,
  );
  writeFileSync(join(source, "Cargo.toml"), '[workspace.package]\nversion = "0.7.5"\n');
  writeFileSync(
    join(root, "engines.required.json"),
    JSON.stringify({ aede: "0.7.5", flaccompagnon: "0.10.0" }),
  );
  try {
    return work(root, source, manifest);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}
function resolver(source, calls, { wrong = false, dirty = false, cold = false } = {}) {
  let metadata = 0;
  return (command, args, cwd, environment) => {
    calls.push({ command, args, cwd, environment });
    if (command === "cargo" && args[0] === "metadata") {
      if (cold && metadata++ === 0) throw Error("uncached");
      return JSON.stringify({
        packages: [
          {
            name: "aede-audio",
            source: wrong ? `git+${repository}?rev=${revision}#${revision}` : null,
            manifest_path: join(source, "crates/aede-audio/Cargo.toml"),
          },
        ],
      });
    }
    if (command === "git" && args[0] === "rev-parse") return revision;
    if (command === "git" && args[0] === "status")
      return dirty ? " M crates/aede-audio/src/lib.rs" : "?? .cargo-ok";
    if (command === "cargo" && args[0] === "fetch") return "";
    throw Error(`unexpected ${command} ${args}`);
  };
}
test("development uses local uncommitted source for the SDK and never selects a release", () =>
  fixture((root, source, manifest) => {
    const calls = [];
    const result = prepareDevelopmentAudioSource({
      root,
      env: {},
      run: resolver(source, calls, { dirty: true }),
    });
    assert.equal(result.revision, revision);
    assert.equal(result.source, source);
    assert.equal(result.development, true);
    assert.equal(result.dirty, true);
    assert.ok(
      readFileSync(join(root, "Cargo.toml"), "utf8").includes('path = "../aede/crates/aede-audio"'),
    );
    assert.notEqual(readFileSync(join(root, "Cargo.toml"), "utf8"), manifest);
    assert.ok(
      calls.every((c) => !(c.command === "cargo" && ["update", "build"].includes(c.args[0]))),
    );
  }));
test("development refuses a remote SDK and restores the previous manifests", () =>
  fixture((root, source, manifest) => {
    assert.throws(
      () =>
        prepareDevelopmentAudioSource({
          root,
          env: {},
          run: resolver(source, [], { wrong: true }),
        }),
      /local working tree/,
    );
    assert.equal(readFileSync(join(root, "Cargo.toml"), "utf8"), manifest);
    assert.ok(readFileSync(join(root, "Cargo.lock"), "utf8").includes(revision));
  }));
test("development can fetch missing local dependencies with a process-scoped Git configuration", () =>
  fixture((root, source) => {
    const calls = [];
    prepareDevelopmentAudioSource({ root, env: {}, run: resolver(source, calls, { cold: true }) });
    assert.ok(calls.some((c) => c.command === "cargo" && c.args[0] === "fetch" && c.cwd === root));
    assert.ok(
      calls
        .filter((c) => c.command === "cargo")
        .every((c) => c.environment.CARGO_NET_GIT_FETCH_WITH_CLI === "true"),
    );
    assert.ok(!calls.some((c) => c.command === "git" && c.args.includes("--global")));
  }));
test("development engine uses the pinned source for both dependencies and the embedded executable", async () => {
  const root = mkdtempSync(join(tmpdir(), "phemios-development-engine-")),
    source = join(root, "source"),
    triple = "aarch64-apple-darwin";
  const folder = join(source, "target", triple, "release");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "aede"), "fixture");
  writeFileSync(
    join(root, "engines.required.json"),
    JSON.stringify({ aede: "0.7.5", flaccompagnon: "0.10.0" }),
  );
  const calls = [];
  try {
    const selected = await prepareEngine({
      root,
      env: {},
      development: true,
      prepare: () => {
        throw Error("stable selection must not run");
      },
      prepareDevelopment: () => ({ source, revision, version: "0.7.5", development: true }),
      run: (command, args, cwd) => {
        calls.push({ command, args, cwd });
        if (command === "rustc") return `host: ${triple}`;
        if (command === "cargo") return "";
        if (command === join(folder, "aede"))
          return JSON.stringify({ aede: "0.7.5", flaccompagnon: "0.10.0" });
        throw Error(`unexpected ${command}`);
      },
    });
    assert.equal(selected.revision, revision);
    assert.equal(
      JSON.parse(readFileSync(join(root, "src-tauri/binaries/versions.json"), "utf8"))
        .audio_revision,
      revision,
    );
    assert.ok(
      calls.some(
        (c) =>
          c.command === "cargo" &&
          c.cwd === source &&
          c.args.includes("--offline") &&
          c.args.includes("--locked"),
      ),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("the command reader accepts dependency metadata larger than two MiB", () => {
  const result = runCommand(
    process.execPath,
    ["-e", "process.stdout.write('x'.repeat(3*1024*1024))"],
    process.cwd(),
  );
  assert.equal(result.length, 3 * 1024 * 1024);
});

test("development cannot silently fall back to GitHub without a sibling checkout", () =>
  fixture((root, source) => {
    rmSync(source, { recursive: true });
    assert.throws(
      () => prepareDevelopmentAudioSource({ root, env: {}, run: () => assert.fail("no fallback") }),
      /sibling aede/,
    );
  }));
