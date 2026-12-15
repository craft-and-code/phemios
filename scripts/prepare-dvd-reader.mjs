/** Build a credential-free DVD reader. The primary application's hardened runtime is unchanged. */
import { spawn } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile),
  root = fileURLToPath(new URL("../", import.meta.url));
export const macosDvdReaderBundle = "phemios-dvd-reader.app";
export async function prepareDvdReader({ development = false } = {}) {
  const environment = { ...process.env };
  delete environment.TAURI_CONFIG; // The parent CLI config must not replace this reader’s isolated context.
  const args = [
    "build",
    "-p",
    "phemios-dvd-reader",
    "--locked",
    ...(development ? [] : ["--release"]),
  ];
  await new Promise((done, reject) => {
    const child = spawn("cargo", args, { cwd: root, stdio: "inherit", env: environment });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? done() : reject(Error("DVD reader build failed"))));
  });
  const { stdout } = await exec("cargo", ["metadata", "--no-deps", "--format-version", "1"], {
    cwd: root,
    maxBuffer: 4_000_000,
  });
  const directory = JSON.parse(stdout).target_directory;
  const target = process.env.CARGO_BUILD_TARGET;
  const executable = join(
    directory,
    ...(target ? [target] : []),
    development ? "debug" : "release",
    `phemios-dvd-reader${process.platform === "win32" ? ".exe" : ""}`,
  );
  const output = join(root, "src-tauri/dvd");
  await mkdir(output, { recursive: true });
  if (process.platform !== "darwin") {
    await cp(
      executable,
      join(output, `phemios-dvd-reader${process.platform === "win32" ? ".exe" : ""}`),
    );
    return;
  }
  const app = join(output, macosDvdReaderBundle),
    contents = join(app, "Contents"),
    binary = join(contents, "MacOS/phemios-dvd-reader");
  await mkdir(join(contents, "MacOS"), { recursive: true });
  await mkdir(join(contents, "Resources"), { recursive: true });
  await cp(executable, binary);
  const config = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"));
  await cp(join(root, "src-tauri/icons/icon.icns"), join(contents, "Resources/icon.icns"));
  await writeFile(
    join(contents, "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleExecutable</key><string>phemios-dvd-reader</string><key>CFBundleIdentifier</key><string>fr.craftandcode.phemios.dvd-reader</string><key>CFBundleName</key><string>Phémios DVD</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>${config.version}</string><key>CFBundleIconFile</key><string>icon.icns</string><key>LSUIElement</key><true/><key>NSHighResolutionCapable</key><true/></dict></plist>`,
  );
  const identity = process.env.APPLE_SIGNING_IDENTITY ?? config.bundle.macOS.signingIdentity ?? "-";
  // Ad-hoc builds cannot satisfy library validation. Keep that C decoder in a
  // separate process, without accounts/credentials; never relax the primary App.
  const flags = identity === "-" ? ["--timestamp=none"] : ["--timestamp", "--options", "runtime"];
  await exec("codesign", ["--force", "--sign", identity, ...flags, app]);
  await exec("codesign", ["--verify", "--strict", app]);
  await rm(join(output, "Phémios DVD.app"), { recursive: true, force: true });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await prepareDvdReader({ development: process.argv.includes("--dev") });
