import { expect, it, vi } from "vitest";
import { analysisImportAvailability } from "./analysis-import-availability";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = {
  server: "https://music.example",
  account: { id: "owner", username: "owner", role: "admin" as const },
};
it("distinguishes an unsupported engine from a known present or absent sidecar", async () => {
  vi.mocked(requestAede).mockResolvedValueOnce({ capabilities: [] });
  expect(await analysisImportAvailability("release:one", "server", owner, () => true)).toEqual({
    supported: false,
    reportPresent: false,
  });
  for (const present of [false, true]) {
    vi.mocked(requestAede)
      .mockResolvedValueOnce({ capabilities: ["analysis_import_status_v1"] })
      .mockResolvedValueOnce({ reference: "release:one", report_present: present });
    expect(await analysisImportAvailability("release:one", "server", owner, () => true)).toEqual({
      supported: true,
      reportPresent: present,
    });
  }
});
it("refuses a foreign album and retires before filesystem inspection on an owner change", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["analysis_import_status_v1"] })
    .mockResolvedValueOnce({ reference: "release:other", report_present: true });
  await expect(
    analysisImportAvailability("release:one", "server", owner, () => true),
  ).rejects.toThrow(/rapport/);
  vi.mocked(requestAede)
    .mockClear()
    .mockResolvedValueOnce({ capabilities: ["analysis_import_status_v1"] });
  expect(
    await analysisImportAvailability("release:one", "server", owner, () => false),
  ).toBeUndefined();
  expect(requestAede).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "preserves album folder availability (%s) independently of a missing report",
  async (folder) => {
    vi.mocked(requestAede)
      .mockResolvedValueOnce({ capabilities: ["analysis_import_status_v1"] })
      .mockResolvedValueOnce({
        reference: "release:one",
        report_present: false,
        folder_available: folder,
      });
    expect(await analysisImportAvailability("release:one", "server", owner, () => true)).toEqual({
      supported: true,
      reportPresent: false,
      folderAvailable: folder,
    });
  },
);

it.each([
  { folder_available: "false", report_present: false },
  { folder_available: null, report_present: false },
  { folder_available: false, report_present: true },
])("rejects malformed or contradictory availability %j", async (fields) => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["analysis_import_status_v1"] })
    .mockResolvedValueOnce({ reference: "release:one", ...fields });
  await expect(
    analysisImportAvailability("release:one", "server", owner, () => true),
  ).rejects.toThrow(/rapport/);
});
