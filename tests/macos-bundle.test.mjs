import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyMacosApp, verifyMacosDmg } from "../scripts/check-macos-bundle.mjs";
import { macosDvdReaderBundle } from "../scripts/prepare-dvd-reader.mjs";

const native = { skip: process.platform !== "darwin" };
const expected = { identifier: "fr.craftandcode.phemios", version: "0.2.0" };
function fixture(check) {
  const root = mkdtempSync(join(tmpdir(), "phemios-signature-test-"));
  try {
    const app = join(root, "Fixture.app");
    const contents = join(app, "Contents");
    mkdirSync(join(contents, "MacOS"), { recursive: true });
    mkdirSync(join(contents, "Resources"));
    const plist = join(contents, "Info.plist");
    writeFileSync(
      plist,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${expected.identifier}</string>
<key>CFBundleShortVersionString</key><string>${expected.version}</string>
<key>CFBundleVersion</key><string>${expected.version}</string>
<key>CFBundleExecutable</key><string>phemios</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSMicrophoneUsageDescription</key><string>Record an explicitly requested room response.</string>
</dict></plist>`,
    );
    const resource = join(contents, "Resources/fixture.txt");
    writeFileSync(resource, "retained resource");
    const source = join(root, "main.c");
    writeFileSync(source, "int main(void) { return 0; }\n");
    const executable = join(contents, "MacOS/phemios");
    const engine = join(contents, "MacOS/phemios-aede");
    execFileSync("clang", [source, "-o", executable]);
    cpSync(executable, engine);
    const entitlements = join(root, "Entitlements.plist");
    writeFileSync(
      entitlements,
      readFileSync(new URL("../src-tauri/Entitlements.plist", import.meta.url)),
    );
    const sign = ({ appAudioInput = true, engineAudioInput = true } = {}) => {
      const command = ["--force", "--sign", "-", "--timestamp=none", "--options", "runtime"];
      execFileSync("codesign", [
        ...command,
        ...(engineAudioInput ? ["--entitlements", entitlements] : []),
        engine,
      ]);
      execFileSync("codesign", [
        ...command,
        ...(appAudioInput ? ["--entitlements", entitlements] : []),
        app,
      ]);
    };
    check({ root, app, engine, resource, plist, sign });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
test("linker-only code signatures are rejected without a complete bundle seal", native, () =>
  fixture(({ app }) => assert.throws(() => verifyMacosApp(app, expected))),
);
test(
  "signed bundles without audio-input entitlement cannot pass the capture-capable release check",
  native,
  () =>
    fixture(({ app, sign }) => {
      sign({ appAudioInput: false });
      assert.throws(() => verifyMacosApp(app, expected), /audio-input entitlement/);
    }),
);
test("the configured entitlement plist grants audio input only", native, () => {
  const config = JSON.parse(
    readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"),
  );
  assert.equal(config.bundle.macOS.entitlements, "Entitlements.plist");
  const path = new URL(`../src-tauri/${config.bundle.macOS.entitlements}`, import.meta.url);
  const rights = JSON.parse(
    execFileSync("plutil", ["-convert", "json", "-o", "-", fileURLToPath(path)], {
      encoding: "utf8",
    }),
  );
  assert.deepEqual(rights, { "com.apple.security.device.audio-input": true });
});
test("a re-signed embedded engine cannot lose its required audio-input entitlement", native, () =>
  fixture(({ app, sign }) => {
    sign({ engineAudioInput: false });
    assert.throws(() => verifyMacosApp(app, expected), /audio-input entitlement/);
  }),
);
test("a signed entitlement cannot substitute for the microphone usage description", native, () =>
  fixture(({ app, plist, sign }) => {
    writeFileSync(
      plist,
      readFileSync(plist, "utf8").replace(
        /<key>NSMicrophoneUsageDescription<\/key><string>[^<]*<\/string>/,
        "",
      ),
    );
    sign();
    assert.throws(() => verifyMacosApp(app, expected), /microphone usage description/);
  }),
);
test("a complete App and its engine verify without altering sealed resources", native, () =>
  fixture(({ app, resource, sign }) => {
    sign();
    const before = readFileSync(resource);
    assert.equal(verifyMacosApp(app, expected).version, expected.version);
    assert.deepEqual(readFileSync(resource), before);
    assert.throws(
      () => verifyMacosApp(app, { ...expected, version: "0.3.0" }),
      /identity\/version/,
    );
  }),
);
test("modified bundle resources cannot pass the release check", native, () =>
  fixture(({ app, resource, sign }) => {
    sign();
    verifyMacosApp(app, expected);
    writeFileSync(resource, "altered resource");
    assert.throws(() => verifyMacosApp(app, expected), /verification failed/);
  }),
);
test("a missing or modified embedded engine cannot pass the release check", native, () =>
  fixture(({ app, engine, sign }) => {
    sign();
    writeFileSync(engine, "altered engine");
    assert.throws(() => verifyMacosApp(app, expected), /verification failed/);
    rmSync(engine);
    assert.throws(() => verifyMacosApp(app, expected));
  }),
);
test(
  "the read-only DMG check validates the actual distributed copy and detects substitution",
  native,
  () =>
    fixture(({ root, app, resource, plist, sign }) => {
      const reader = join(app, "Contents/Resources/dvd", macosDvdReaderBundle);
      mkdirSync(join(reader, "Contents/MacOS"), { recursive: true });
      cpSync(join(app, "Contents/MacOS/phemios"), join(reader, "Contents/MacOS/phemios"));
      writeFileSync(
        join(reader, "Contents/Info.plist"),
        readFileSync(plist, "utf8").replace(
          expected.identifier,
          `${expected.identifier}.dvd-reader`,
        ),
      );
      execFileSync("codesign", ["--force", "--sign", "-", reader]);
      sign();
      const reference = verifyMacosApp(app, expected);
      const dmg = join(root, "fixture.dmg");
      execFileSync("hdiutil", [
        "create",
        "-quiet",
        "-fs",
        "HFS+",
        "-format",
        "UDZO",
        "-srcfolder",
        app,
        dmg,
      ]);
      assert.deepEqual(verifyMacosDmg(dmg, expected, reference), reference);
      writeFileSync(resource, "another correctly signed build");
      sign();
      assert.throws(
        () => verifyMacosDmg(dmg, expected, verifyMacosApp(app, expected)),
        /does not contain/,
      );
    }),
);
