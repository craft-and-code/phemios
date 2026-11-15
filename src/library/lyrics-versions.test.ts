import { expect, test } from "vitest";
import { lyricsResult } from "./lyrics-versions";
import type { Job } from "./jobs";
const completed = (status: string, versions: unknown): Job => ({
  task_id: 1,
  kind: "lyrics",
  status: "completed",
  result: {
    exit_code: 0,
    stderr: "",
    stdout: "Progress\nAEDE_LYRICS_RESULT " + JSON.stringify({ status, versions }) + "\nCompleted",
    output_truncated: false,
  },
});
test("a completed lookup can still require choosing a timed version", () => {
  const versions = [{ id: 13, album: "Original", duration_secs: 121, first_cue_ms: 8300 }];
  expect(lyricsResult(completed("choose", versions))).toEqual({ status: "choose", versions });
  expect(lyricsResult(completed("missing", []))?.status).toBe("missing");
  expect(lyricsResult(completed("choose", [...versions, ...versions]))).toBeUndefined();
  expect(
    lyricsResult(completed("choose", [{ ...versions[0], duration_secs: -1 }])),
  ).toBeUndefined();
  expect(lyricsResult({ ...completed("choose", versions), status: "running" })).toBeUndefined();
  const truncated = completed("choose", versions);
  truncated.result!.output_truncated = true;
  expect(lyricsResult(truncated)).toBeUndefined();
});
