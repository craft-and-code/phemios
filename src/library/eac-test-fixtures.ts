// Fictional evidence for unit and component checks, never a user's library result.
import type { EacReport } from "./eac";
export function eacFixture(): EacReport {
  return {
    reference: "release:example",
    current: true,
    checked_at: 1,
    logs: [
      {
        id: "1111111111111111",
        name: "Extraction.log",
        log: {
          version: 1,
          encoding: "utf-8",
          text: "Fictional EAC fixture",
          sessions: [
            {
              version: "Exact Audio Copy V1.8",
              supported_language: true,
              complete: true,
              extraction: "match",
              include_null_samples: true,
              range: false,
              settings: ["Read mode : Secure"],
              databases: ["Accurately ripped (confidence 2) [12345678] (AR v2)"],
              log_checksum: "unknown",
              checksum_value: null,
              warnings: [],
              tracks: [
                {
                  number: 1,
                  filename: "01 Example.wav",
                  test_crc: "12345678",
                  copy_crc: "12345678",
                  test_copy: "match",
                  copy_ok: true,
                  frames: 588,
                  problems: [],
                  accurate_rip: [],
                },
              ],
            },
          ],
        },
        checks: [
          {
            session: 0,
            track: 1,
            id: "track:example",
            audio_crc: "match",
            actual_crc: "12345678",
            baseline: "unknown",
            file_digest: { md5: "1".repeat(32), sha256: "2".repeat(64), crc32: "12345678" },
            reference_digest: { md5: "1".repeat(32), sha256: "2".repeat(64), crc32: "12345678" },
            flac_md5: "Verified",
            reason: null,
          },
        ],
      },
    ],
  };
}
