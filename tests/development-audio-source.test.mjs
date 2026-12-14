import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareDevelopmentAudioSource } from "../scripts/development-audio-source.mjs";
import { prepareEngine } from "../scripts/prepare-engine.mjs";
import { pinnedManifest, repository, runCommand } from "../scripts/audio-source.mjs";
const revision = "a".repeat(40);
function fixture(work) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "phemios-development-source-"))),
    root = join(parent, "phemios"),
    source = join(parent, "aede");
  mkdirSync(root);
  mkdirSync(source);
  for (const name of ["aede-audio", "aede-dsp", "aede-autoeq", "aede-cli"]) {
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
test("invalid inherited Git configuration leaves development preparation retryable", () =>
  fixture((root, source, manifest) => {
    assert.throws(
      () =>
        prepareDevelopmentAudioSource({
          root,
          env: { GIT_CONFIG_COUNT: "invalid" },
          run: resolver(source, []),
        }),
      /Invalid inherited Git configuration count/,
    );
    assert.equal(existsSync(join(root, ".audio-source", "prepare.lock")), false);
    assert.equal(readFileSync(join(root, "Cargo.toml"), "utf8"), manifest);
    prepareDevelopmentAudioSource({ root, env: {}, run: resolver(source, []) });
  }));
test("development describes how to retry an interrupted preparation without replacing its lock", () =>
  fixture((root, source, manifest) => {
    const lock = join(root, ".audio-source", "prepare.lock");
    mkdirSync(lock, { recursive: true });
    assert.throws(
      () => prepareDevelopmentAudioSource({ root, env: {}, run: resolver(source, []) }),
      /rmdir \.audio-source\/prepare\.lock/,
    );
    assert.equal(existsSync(lock), true);
    assert.equal(readFileSync(join(root, "Cargo.toml"), "utf8"), manifest);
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
    windows = process.platform === "win32",
    triple = windows ? "x86_64-pc-windows-msvc" : "aarch64-apple-darwin";
  const folder = join(source, "target", triple, "release");
  const executable = join(folder, windows ? "aede.exe" : "aede");
  mkdirSync(folder, { recursive: true });
  writeFileSync(executable, "fixture");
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
        if (command === executable)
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

test("development unifies transitive Git audio with the local SDK and releases remove the override", () =>
  fixture((root, source) => {
    for (const name of ["aede-audio", "aede-dsp", "aede-autoeq", "aede-cli"]) {
      const directory = join(source, "crates", name);
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, "Cargo.toml"),
        `[package]\nname = "${name}"\nversion = "0.7.5"\nedition = "2024"\n[lib]\npath = "lib.rs"\n`,
      );
      writeFileSync(join(directory, "lib.rs"), "");
    }
    writeFileSync(
      join(source, "Cargo.toml"),
      '[workspace]\nmembers = ["crates/*"]\nresolver = "2"\n[workspace.package]\nversion = "0.7.5"\n',
    );
    runCommand("cargo", ["generate-lockfile", "--offline"], source, {
      CARGO_HOME: join(root, "cargo-cache"),
    });
    const git = (...args) =>
      runCommand(
        "git",
        ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args],
        source,
      );
    git("init", "--quiet");
    git("add", ".");
    git("-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Fixture");
    const commit = git("rev-parse", "HEAD");
    mkdirSync(join(root, "analysis"));
    writeFileSync(
      join(root, "analysis/Cargo.toml"),
      `[package]\nname = "analysis-fixture"\nversion = "0.1.0"\nedition = "2024"\n[lib]\npath = "lib.rs"\n[dependencies]\naede-audio = { git = "${repository}", rev = "${commit}" }\naede-dsp = { git = "${repository}", rev = "${commit}" }\n`,
    );
    writeFileSync(join(root, "analysis/lib.rs"), "");
    mkdirSync(join(root, "native"));
    writeFileSync(join(root, "native/lib.rs"), "");
    writeFileSync(
      join(root, "native/Cargo.toml"),
      '[package]\nname = "native-fixture"\nversion = "0.1.0"\nedition = "2024"\n[lib]\npath = "lib.rs"\n[dependencies]\naede-audio = { workspace = true }\nanalysis-fixture = { path = "../analysis" }\n',
    );
    writeFileSync(
      join(root, "Cargo.toml"),
      `[workspace]\nmembers = ["analysis", "native"]\nresolver = "2"\n[workspace.dependencies]\naede-audio = { git = "${repository}", rev = "${commit}" }\n`,
    );
    writeFileSync(join(root, "Cargo.lock"), "");
    const environment = { CARGO_HOME: join(root, "cargo-cache") };
    const execute = (command, args, cwd, overrides) =>
      runCommand(command, args, cwd, { ...overrides, ...environment });
    prepareDevelopmentAudioSource({ root, env: {}, run: execute });
    const metadata = JSON.parse(
      execute("cargo", ["metadata", "--format-version=1", "--locked", "--offline"], root),
    );
    for (const name of ["aede-audio", "aede-dsp"]) {
      const packages = metadata.packages.filter((p) => p.name === name);
      assert.equal(packages.length, 1);
      assert.equal(packages[0].source, null);
      assert.equal(packages[0].manifest_path, join(source, "crates", name, "Cargo.toml"));
    }
    const development = readFileSync(join(root, "Cargo.toml"), "utf8");
    const released = pinnedManifest(development, revision);
    assert.ok(!released.includes("../aede"));
    assert.ok(!released.includes("[patch."));
  }));

test("development resolves the featureless MCP contract from the same exact working tree", () =>
  fixture((root, source, manifest) => {
    const sdk = resolver(source, []);
    writeFileSync(
      join(root, "Cargo.toml"),
      manifest +
        `aede-mcp = { git = "${repository}", rev = "${revision}", default-features = false }\n`,
    );
    prepareDevelopmentAudioSource({
      root,
      env: {},
      run: (...args) => {
        const reply = sdk(...args);
        if (args[0] !== "cargo" || args[1][0] !== "metadata") return reply;
        const metadata = JSON.parse(reply);
        metadata.packages.push({
          name: "aede-mcp",
          source: null,
          manifest_path: join(source, "crates/aede-mcp/Cargo.toml"),
        });
        return JSON.stringify(metadata);
      },
    });
    const actual = readFileSync(join(root, "Cargo.toml"), "utf8");
    assert.match(
      actual,
      /aede-mcp = \{ path = "\.\.\/aede\/crates\/aede-mcp", default-features = false \}/,
    );
  }));
