import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { copyDvdTree } from "../scripts/dvd-files.mjs";
test(
  "packaged DVD library links survive removal of the read-only source and staging roots",
  { skip: process.platform === "win32" },
  async () => {
    const directory = await mkdtemp(join(tmpdir(), "phemios-dvd-links-"));
    try {
      const source = join(directory, "mounted"),
        staging = join(directory, "staging"),
        runtime = join(directory, "runtime");
      await mkdir(source);
      await writeFile(join(source, "libvlccore.9"), "fixture");
      await symlink("libvlccore.9", join(source, "libvlccore"));
      await copyDvdTree(source, staging);
      await copyDvdTree(staging, runtime);
      await rm(source, { recursive: true });
      await rm(staging, { recursive: true });
      assert.equal(await readFile(join(runtime, "libvlccore"), "utf8"), "fixture");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);
