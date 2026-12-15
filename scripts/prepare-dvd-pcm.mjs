import { copyDvdTree, dvdPlugin } from "./dvd-files.mjs";
/** Build the approved libVLC 3 audio-memory module with native precision and speaker metadata. */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, mkdtemp, rm, cp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile),
  root = fileURLToPath(new URL("../", import.meta.url));
export const vlcSourceHash = "e7cab503d1d7d5849b89d2cf0e1ee60d0ef6d012407791b644b9cfc0cc225fdf";
export async function pcmPatchHash() {
  return createHash("sha256")
    .update(await readFile(join(root, "crates/phemios-dvd/native/amem-f64.patch")))
    .update(await readFile(join(root, "crates/phemios-dvd/native/lpcm-packing.patch")))
    .update(await readFile(join(root, "crates/phemios-dvd/native/pcm-converter.patch")))
    .digest("hex");
}
export async function buildDvdPcm(destination) {
  const cache = join(root, ".engine-cache/dvd");
  await mkdir(cache, { recursive: true });
  const archive = join(cache, "vlc-3.0.24.tar.xz");
  let bytes;
  try {
    bytes = await readFile(archive);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (!bytes) {
    const response = await fetch("https://download.videolan.org/vlc/3.0.24/vlc-3.0.24.tar.xz", {
      signal: AbortSignal.timeout(120000),
      redirect: "error",
    });
    if (!response.ok) throw Error("VLC source download refused");
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 35_000_000) throw Error("VLC source exceeds its bound");
      chunks.push(chunk);
    }
    bytes = Buffer.concat(chunks);
  }
  if (createHash("sha256").update(bytes).digest("hex") !== vlcSourceHash)
    throw Error("VLC source SHA-256 mismatch");
  await writeFile(archive, bytes);
  const temporary = await mkdtemp(join(tmpdir(), "phemios-dvd-pcm-"));
  try {
    await exec("tar", [
      "-xf",
      archive,
      "-C",
      temporary,
      "vlc-3.0.24/include",
      "vlc-3.0.24/modules/audio_output/amem.c",
      "vlc-3.0.24/modules/codec/lpcm.c",
      "vlc-3.0.24/modules/audio_filter/converter/format.c",
      "vlc-3.0.24/compat/poll.c",
    ]);
    const source = join(temporary, "vlc-3.0.24");
    const windowsCompat = join(temporary, "windows-compat.h");
    if (process.platform === "win32") {
      // The upstream Windows build declares its poll replacement through config.h.
      await writeFile(
        windowsCompat,
        "#include <winsock2.h>\nint poll(struct pollfd *, unsigned, int);\n",
      );
    }
    for (const patch of ["amem-f64", "lpcm-packing", "pcm-converter"])
      await exec(
        process.env.PHEMIOS_VLC_PATCH ?? "patch",
        [
          "--batch",
          "--fuzz=0",
          "-p1",
          "-i",
          join(root, `crates/phemios-dvd/native/${patch}.patch`),
        ],
        { cwd: source },
      );
    for (const [module, file] of [
      ["amem", "audio_output/amem.c"],
      ["lpcm", "codec/lpcm.c"],
      ["audio_format", "audio_filter/converter/format.c"],
    ]) {
      const extension =
        process.platform === "darwin" ? "dylib" : process.platform === "win32" ? "dll" : "so";
      const output = join(destination, "plugins", `lib${module}_plugin.${extension}`);
      const args = [
        "-std=gnu11",
        "-fPIC",
        process.platform === "darwin" ? "-dynamiclib" : "-shared",
        "-D__PLUGIN__",
        `-DMODULE_STRING="${module}"`,
        "-DN_(x)=x",
        "-D_(x)=x",
        `-I${join(source, "include")}`,
        join(source, "modules", file),
      ];
      if (process.platform === "darwin") args.push(`-L${join(destination, "lib")}`, "-lvlccore");
      else if (process.platform === "win32") {
        const library = process.env.PHEMIOS_VLC_IMPORT_LIBRARY;
        if (!library)
          throw Error(
            "DVD PCM64 needs the matching VLC 3.0.24 import library or DLL (PHEMIOS_VLC_IMPORT_LIBRARY) and a MinGW-compatible C compiler (PHEMIOS_VLC_CC or CC).",
          );
        args.push("-include", windowsCompat, join(source, "compat/poll.c"), library, "-lws2_32");
      } else {
        const library = (await readdir(join(destination, "lib"))).find((n) =>
          n.startsWith("libvlccore.so."),
        );
        if (!library) throw Error("VLC core missing");
        args.push(join(destination, "lib", library), "-lm");
      }
      args.push("-o", output);
      await exec(process.env.PHEMIOS_VLC_CC ?? process.env.CC ?? "cc", args, {
        maxBuffer: 2_000_000,
      });
    }
    for (const patch of ["amem-f64", "lpcm-packing", "pcm-converter"])
      await cp(
        join(root, `crates/phemios-dvd/native/${patch}.patch`),
        join(destination, `licenses/${patch}.patch`),
      );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
/** Installed libraries remain untouched. Private copied plugins use the same versioned PCM64 ABI. */
export async function prepareInstalledDvdPcm() {
  const destination = join(root, "src-tauri/dvd");
  let installation = process.env.PHEMIOS_VLC_RUNTIME;
  if (!installation) {
    installation =
      process.platform === "win32"
        ? "C:/Program Files/VideoLAN/VLC"
        : (await exec("pkg-config", ["--variable=libdir", "libvlc"])).stdout.trim();
  }
  if (!installation || !isAbsolute(installation)) throw Error("VLC 3.0.24 native runtime missing");
  const library = installation;
  const plugins =
    process.platform === "win32"
      ? join(installation, "plugins")
      : join(installation, "vlc/plugins");
  const patch = await pcmPatchHash();
  const stamp = `dvd-pcm64-v3 ${process.platform} ${process.arch} ${installation} ${patch}\n`;
  try {
    if ((await readFile(join(destination, "runtime.txt"), "utf8")) === stamp) return;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const staging = await mkdtemp(join(tmpdir(), "phemios-dvd-runtime-"));
  try {
    await mkdir(join(staging, "lib"));
    await mkdir(join(staging, "licenses"));
    for (const entry of await readdir(library)) {
      if (process.platform === "win32" ? /\.dll$/i.test(entry) : /^libvlc(core)?\.so/.test(entry))
        await cp(join(library, entry), join(staging, "lib", entry), { dereference: true });
    }
    await cp(plugins, join(staging, "plugins"), {
      recursive: true,
      filter: async (p) => (await stat(p)).isDirectory() || dvdPlugin(p),
      verbatimSymlinks: true,
      preserveTimestamps: true,
    });
    // Distro plugins may live in subdirectories; keep one selected amem implementation.
    async function removeAmem(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) await removeAmem(path);
        else if (/^lib(?:amem|lpcm|audio_format)_plugin\./.test(entry.name)) await rm(path);
      }
    }
    await removeAmem(join(staging, "plugins"));
    for (const name of ["COPYING", "COPYING.LIB", "THIRD_PARTY_NOTICES.md"])
      await cp(join(root, "crates/phemios-dvd", name), join(staging, "licenses", name));
    await buildDvdPcm(staging);
    await cp(join(destination, "README.md"), join(staging, "README.md"));
    await rm(destination, { recursive: true, force: true });
    await copyDvdTree(staging, destination);
    await writeFile(join(destination, "runtime.txt"), stamp);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
