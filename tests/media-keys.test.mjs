import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

test(
  "cold Play consumes one matched press without taking other Mac keys",
  { skip: process.platform !== "darwin" },
  () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const scratch = mkdtempSync(join(tmpdir(), "phemios-media-keys-"));
    const probe = join(scratch, "test");
    try {
      execFileSync(
        "xcrun",
        [
          "clang",
          "-fobjc-arc",
          "-Wall",
          "-Wextra",
          "-Werror",
          "-Isrc-tauri/src",
          "tests/fixtures/media-keys.m",
          "-framework",
          "AppKit",
          "-framework",
          "ApplicationServices",
          "-framework",
          "MediaPlayer",
          "-o",
          probe,
        ],
        { cwd },
      );
      execFileSync(probe);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  },
);
