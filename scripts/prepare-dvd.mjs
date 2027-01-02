import { copyDvdTree, dvdPlugin } from "./dvd-files.mjs";
/** Prepare the explicitly approved DVD runtime. No Java/JAR or Blu-ray disc-access component is copied. */
import { buildDvdPcm, pcmPatchHash, prepareInstalledDvdPcm } from "./prepare-dvd-pcm.mjs";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const version = "3.0.24";
const hashes = {
  arm64: "64a89d93cdd30b0e97131743e246373db82d6826ea882d265d46d74b136da2b7",
  x64: "1ef6c903e2dc026d4e58ddf7b2a9ed0eb6f8caf80a9a9f46f96490340b962707",
};
export async function prepareDvd() {
  if (process.platform !== "darwin") return prepareInstalledDvdPcm(); // Native packaged VLC 3 is discovered on Windows/Linux.
  const expected = hashes[process.arch];
  if (!expected) throw Error("Unsupported macOS DVD runtime architecture");
  const destination = join(root, "src-tauri/dvd");
  const config = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"));
  const identity = process.env.APPLE_SIGNING_IDENTITY ?? config.bundle.macOS.signingIdentity ?? "-";
  const signing = createHash("sha256").update(identity).digest("hex");
  const stamp = `dvd-v6-pcm64 ${await pcmPatchHash()} ${version} ${process.arch} ${expected} ${signing}\n`;
  try {
    if ((await readFile(join(destination, "runtime.txt"), "utf8")) === stamp) return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporary = await mkdtemp(join(tmpdir(), "phemios-dvd-"));
  const mounted = join(temporary, "volume");
  let attached = false;
  try {
    const variant = process.arch === "arm64" ? "arm64" : "intel64";
    const url = `https://download.videolan.org/vlc/${version}/macosx/vlc-${version}-${variant}.dmg`;
    console.log(`[Phémios] Preparing DVD libVLC ${version} (${variant}), without Java`);
    const response = await fetch(url, { signal: AbortSignal.timeout(120000), redirect: "error" });
    if (!response.ok || Number(response.headers.get("content-length")) > 100_000_000)
      throw Error("DVD runtime download refused");
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 100_000_000) throw Error("DVD runtime exceeds its bound");
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (createHash("sha256").update(bytes).digest("hex") !== expected)
      throw Error("DVD runtime SHA-256 mismatch");
    const image = join(temporary, "vlc.dmg");
    await writeFile(image, bytes, { mode: 0o600 });
    await exec("hdiutil", ["attach", "-readonly", "-nobrowse", "-mountpoint", mounted, image]);
    attached = true;
    const source = join(mounted, "VLC.app/Contents/MacOS"),
      staging = join(temporary, "dvd");
    await mkdir(staging);
    await copyDvdTree(join(source, "lib"), join(staging, "lib"));
    await cp(join(source, "plugins"), join(staging, "plugins"), {
      recursive: true,
      filter: (p) => p === join(source, "plugins") || dvdPlugin(p),
      preserveTimestamps: true,
    });
    await mkdir(join(staging, "licenses"));
    for (const name of ["COPYING", "COPYING.LIB", "THIRD_PARTY_NOTICES.md"])
      await cp(join(root, "crates/phemios-dvd", name), join(staging, "licenses", name));
    // Match the application identity; never disable hardened-runtime library validation.
    async function sign(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) await sign(path);
        else if (entry.isFile() && entry.name.endsWith(".dylib"))
          await exec("codesign", [
            "--force",
            "--sign",
            identity,
            identity === "-" ? "--timestamp=none" : "--timestamp",
            path,
          ]);
      }
    }
    await buildDvdPcm(staging);
    await sign(staging);
    await cp(join(destination, "README.md"), join(staging, "README.md"));
    await mkdir(dirname(destination), { recursive: true });
    await rm(destination, { recursive: true, force: true });
    await copyDvdTree(staging, destination);
    await writeFile(join(destination, "runtime.txt"), stamp);
  } finally {
    if (attached) await exec("hdiutil", ["detach", mounted]);
    await rm(temporary, { recursive: true, force: true });
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  await prepareDvd();
