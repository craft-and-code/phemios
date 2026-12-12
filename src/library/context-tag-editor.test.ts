import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
it("a confirmed file-tag write submits a typed incremental scan for the same source and account", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  const owner = library.session()!;
  const snapshot = {
    revision: "a".repeat(64),
    format: "VorbisComments",
    fields: { title: ["Original"] },
    available: [],
  };
  vi.mocked(requestAede).mockImplementation(async (path, _query, _method, body) => {
    if (path === "/api/v1/status") return { capabilities: ["file_tags_cache_v1"] } as never;
    if (path.endsWith("/read"))
      return {
        items: [
          {
            reference: "track:fixture",
            file_name: "fixture.flac",
            snapshot: (body as { cached?: boolean })?.cached
              ? { ...snapshot, revision: null }
              : snapshot,
            ...((body as { cached?: boolean })?.cached ? { cached: true } : {}),
          },
        ],
        errors: [],
        requires_approval: false,
      } as never;
    if (path.endsWith("/write"))
      return {
        items: [
          {
            reference: "track:fixture",
            snapshot: { ...snapshot, revision: "b".repeat(64), fields: { title: ["Changed"] } },
          },
        ],
      } as never;
    if (path === "/api/admin/v1/scan") return { task_id: 18, status: "queued" } as never;
    return {} as never;
  });
  await library.tagEditor.add(["track:@phemios/local/fixture"]);
  library.tagEditor.change("track:@phemios/local/fixture", "title", ["Changed"]);
  await library.tagEditor.beginReview();
  await library.tagEditor.confirm("fixture-primary-password");
  expect(requestAede).toHaveBeenCalledWith(
    "/api/admin/v1/file-tags/write",
    {},
    "POST",
    expect.objectContaining({ approval_password: "fixture-primary-password" }),
    "local",
    owner,
  );
  expect(requestAede).toHaveBeenCalledWith("/api/admin/v1/scan", {}, "POST", {}, "local", owner);
  expect(library.tagEditor.pending()).toEqual([]);
});
