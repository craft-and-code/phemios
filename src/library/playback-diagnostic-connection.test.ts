import { expect, it, vi } from "vitest";
import { readPlaybackConnection } from "./playback-diagnostic-connection";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import type { requestAede } from "../platform/desktop";
const status = {
  status: "ok",
  api_version: 1,
  catalog_loaded: true,
  versions: { aede: "0.7.5", flaccompagnon: "0.10.0" },
  capabilities: ["missing_label_logos_v1"],
};
it("confirms the captured login before accepting public server metadata", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({ id: "same-id", enabled: true })
    .mockResolvedValueOnce(status);
  const owner = diagnosticOwner("fixture");
  expect(
    await readPlaybackConnection(owner, "local", () => true, request as typeof requestAede),
  ).toMatchObject({
    api: 1,
    catalogLoaded: true,
    versions: status.versions,
    capabilities: status.capabilities,
  });
  expect(request.mock.calls.map((row) => row[0])).toEqual([
    "/api/auth/v1/session",
    "/api/v1/status",
  ]);
  expect(request.mock.calls.every((row) => row[4] === "local" && row[5] === owner)).toBe(true);
});
it("retires an old login between requests and refuses malformed version metadata", async () => {
  let current = true;
  const request = vi.fn().mockImplementation(async () => {
    current = false;
    return {};
  });
  expect(
    await readPlaybackConnection(
      diagnosticOwner("fixture"),
      "local",
      () => current,
      request as typeof requestAede,
    ),
  ).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
  const invalid = vi
    .fn()
    .mockResolvedValueOnce({ id: "same-id", enabled: true })
    .mockResolvedValueOnce({ ...status, versions: { aede: "invalid" } });
  await expect(
    readPlaybackConnection(
      diagnosticOwner("fixture"),
      "local",
      () => true,
      invalid as typeof requestAede,
    ),
  ).rejects.toThrow();
});

it("refuses an unconfirmed or mismatched account before publishing a healthy connection", async () => {
  for (const answer of [
    null,
    {},
    { id: "someone-else", enabled: true },
    { id: "same-id", enabled: false },
  ]) {
    const request = vi.fn().mockResolvedValueOnce(answer).mockResolvedValueOnce(status);
    await expect(
      readPlaybackConnection(
        diagnosticOwner("fixture"),
        "server",
        () => true,
        request as typeof requestAede,
      ),
    ).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  }
});
