import { afterEach, expect, it, vi } from "vitest";
import { applicationFixture } from "../library/application-test-fixtures";
import { fixture, original, reference } from "./test-fixtures";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));
it("MCP can prepare tag edits but exposes no disk-write or primary-password operation", async () => {
  const app = applicationFixture(),
    f = fixture();
  cleanups.push(app.dispose, f.dispose);
  Object.assign(app.owner.account, { role: "admin", id: "local" });
  Object.assign(app.library, { tagEditor: f.editor });
  await app.run({ type: "file_tags", operation: "add", references: ["track:one"] });
  await app.run({
    type: "file_tags",
    operation: "stage",
    edits: [{ reference: "track:one", field: "album", values: ["Proposed"] }],
  });
  expect(f.editor.rows()[0]!.draft.album).toEqual(["Proposed"]);
  expect(f.editor.rows()[0]!.snapshot.fields.album).toEqual(original.fields.album);
  expect(f.request).toHaveBeenCalledTimes(1);
  expect((await app.run({ type: "file_tags", operation: "list" })).total).toBe(1);
  await app.run({ type: "file_tags", operation: "discard", references: ["track:one"] });
  expect(f.editor.pending()).toEqual([]);
  expect(f.editor.rows()[0]!.reference).toBe(reference);
});
it("MCP refuses a reader even when an editor controller is present", async () => {
  const app = applicationFixture(),
    f = fixture();
  cleanups.push(app.dispose, f.dispose);
  Object.assign(app.library, { tagEditor: f.editor });
  await expect(
    app.run({ type: "file_tags", operation: "add", references: ["track:one"] }),
  ).rejects.toThrow(/administrator/);
  expect(f.request).not.toHaveBeenCalled();
});
