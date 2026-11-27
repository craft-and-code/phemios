import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { localDevelopmentPackages } from "../scripts/development-vendor-source.mjs";

test("local development admits owned crates but refuses changed or escaped vendor sources", async () => {
  const parent = await mkdtemp(join(tmpdir(), "local-aede-provenance-"));
  const root = join(parent, "phemios"),
    source = join(parent, "aede");
  try {
    await mkdir(root);
    await mkdir(join(source, "crates/aede-audio"), { recursive: true });
    await mkdir(join(source, "vendor/example-1.0.0"), { recursive: true });
    await writeFile(
      join(root, "Cargo.toml"),
      '[workspace.dependencies]\naede-audio = { path = "../aede/crates/aede-audio" }\naede-autoeq = { path = "../aede/crates/aede-autoeq" }\n',
    );
    const sdk = join(source, "crates/aede-audio/Cargo.toml"),
      vendor = join(source, "vendor/example-1.0.0/Cargo.toml");
    await writeFile(sdk, "owned source");
    await writeFile(vendor, "reviewed vendor");
    const git = (...args) => {
      const r = spawnSync(
        "git",
        ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args],
        { cwd: source, encoding: "utf8" },
      );
      assert.equal(r.status, 0, r.stderr);
    };
    git("init", "--quiet");
    git("add", ".");
    git("-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Fixture");
    const metadata = {
      packages: [
        { id: "sdk", name: "aede-audio", source: null, version: "0.7.5", manifest_path: sdk },
        { id: "vendor", name: "example", source: null, version: "1.0.0", manifest_path: vendor },
        {
          id: "escape",
          name: "aede-dsp",
          source: null,
          version: "0.7.5",
          manifest_path: join(parent, "elsewhere/Cargo.toml"),
        },
      ],
    };
    await writeFile(sdk, "uncommitted development source");
    assert.deepEqual([...(await localDevelopmentPackages(root, metadata))].sort(), [
      "sdk",
      "vendor",
    ]);
    await writeFile(
      join(root, "Cargo.toml"),
      '[workspace.dependencies]\naede-audio = { path = "../aede/crates/aede-audio" }\naede-autoeq = { path = "../aede/crates/aede-autoeq" }\naede-devices = { path = "../aede/crates/aede-devices" }\naede-mcp = { path = "../aede/crates/aede-mcp", default-features = false }\n',
    );
    for (const name of ["aede-devices", "aede-core", "aede-moods", "aede-accounts", "aede-mcp"]) {
      const directory = join(source, "crates", name);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "Cargo.toml"), "owned first-party source");
      metadata.packages.push({
        id: name,
        name,
        source: null,
        version: "0.7.5",
        manifest_path: join(directory, "Cargo.toml"),
      });
    }
    assert.deepEqual([...(await localDevelopmentPackages(root, metadata))].sort(), [
      "aede-accounts",
      "aede-core",
      "aede-devices",
      "aede-mcp",
      "aede-moods",
      "sdk",
      "vendor",
    ]);
    await writeFile(vendor, "unreviewed vendor edit");
    await assert.rejects(localDevelopmentPackages(root, metadata), /vendor source changed/);
    await writeFile(join(root, "Cargo.toml"), "[workspace]\n");
    assert.equal((await localDevelopmentPackages(root, metadata)).size, 0);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
