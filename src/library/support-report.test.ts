import { expect, it } from "vitest";
import { supportCatalogue, supportHostFacts, supportPlayback } from "./support-report";

it("retains system and catalogue facts without exposing filesystem, account or device identities", () => {
  const privateString = "unsafe-personal-fixture";
  const payload = JSON.parse(
    JSON.stringify({
      host: supportHostFacts({
        os: "macos",
        osVersion: "26.1",
        architecture: "aarch64",
        hostname: privateString,
        logicalCpus: 8,
        memoryBytes: 16000,
        appStorage: { freeBytes: 10, path: privateString },
        localCatalogue: { backend: "sqlite", sizeBytes: 1234, path: privateString },
      }),
      library: supportCatalogue({ tracks: 55, releases: 8, catalog_revision: privateString }),
      playback: supportPlayback(
        { transport: "pcm", underrun_frames: 16, device: privateString },
        "dsp",
      ),
    }),
  );
  expect(JSON.stringify(payload)).not.toContain(privateString);
  expect(payload).toEqual({
    host: {
      os: "macos",
      osVersion: "26.1",
      architecture: "aarch64",
      logicalCpus: 8,
      memoryBytes: 16000,
      freeBytes: 10,
      localCatalogue: { backend: "sqlite", sizeBytes: 1234 },
    },
    library: { tracks: 55, releases: 8 },
    playback: { transport: "pcm", selectedPolicy: "dsp", underrunFrames: 16 },
  });
});
