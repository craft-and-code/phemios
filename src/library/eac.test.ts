import { beforeEach, expect, it, vi } from "vitest";
import { decodeEac, readEac } from "./eac";
import { eacFixture } from "./eac-test-fixtures";
import { getRuntimeInfo, requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ getRuntimeInfo: vi.fn(), requestAede: vi.fn() }));
const owner: AccountSession = {
  server: "http://localhost:1",
  account: { id: "example", username: "reader", role: "user" },
  nativeSession: "original",
};
beforeEach(() => {
  vi.mocked(getRuntimeInfo).mockReset();
  vi.mocked(requestAede).mockReset();
});
it("rejects malformed evidence instead of reporting healthy files", () => {
  const report = eacFixture();
  expect(decodeEac(report, report.reference)).toEqual(report);
  for (const value of [
    null,
    { ...report, reference: "release:another" },
    { ...report, current: "yes" },
    { ...report, logs: [...report.logs, ...report.logs] },
  ])
    expect(() => decodeEac(value, report.reference)).toThrow();
  const bad = eacFixture();
  bad.logs[0]!.checks[0]!.file_digest!.sha256 = "not a digest";
  expect(() => decodeEac(bad, bad.reference)).toThrow();
});
it("omits unsupported bridges and never starts verification while reading", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: [],
  });
  expect((await readEac("release:example", owner, () => true)).logs).toEqual([]);
  expect(requestAede).not.toHaveBeenCalled();
});
it("keeps reads scoped to the original login and retires late answers", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: ["eac_verification_v1"],
  });
  let current = true;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["eac_verification_v1"] })
    .mockImplementationOnce(async () => {
      current = false;
      return eacFixture();
    });
  expect((await readEac("release:example", owner, () => current)).logs).toEqual([]);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/v1/analysis/eac",
    { ref: "release:example" },
    "GET",
    null,
    "server",
    owner,
  );
});
