import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createTagEditor } from "../tag-editor/controller";
import { original, owner, reference } from "../tag-editor/test-fixtures";
import type { ApplicationCommand } from "./application-command";
import { createApplicationControls } from "./application-controls";
import { installFileTagApplicationControls } from "./application-file-tags";
import type { AccountSession } from "./server";

const rawReference = "track:one";
const pictureId = "a".repeat(64);
const picture = { id: pictureId, role: 3, format: "png", bytes: 4097, reference, count: 1 };

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((dispose) => dispose()));

function setup(comment = "") {
  return createRoot((dispose) => {
    cleanups.push(dispose);
    const [session, setSession] = createSignal<AccountSession>(owner);
    const request = vi.fn(async (path: string, body: unknown) => {
      if (path.endsWith("/read"))
        return {
          items: [
            {
              reference: rawReference,
              file_name: "one.flac",
              snapshot: { ...original, fields: { ...original.fields, comment: [comment] } },
            },
          ],
          errors: [],
          requires_approval: false,
        };
      if (path.endsWith("/pictures"))
        return body && "id" in (body as object)
          ? { ...picture, encoded: "93".repeat(picture.bytes) }
          : { items: [picture], partial: false };
      throw Error("Unexpected request");
    });
    const source = () => "local" as const;
    const tagEditor = createTagEditor({
      scope: () => ({ source: source(), owner: session() }),
      pictures: async () => true,
      request,
    });
    const applicationControls = createApplicationControls();
    const navigate = vi.fn((command) => ({ route: command.route }));
    applicationControls.register("navigate", navigate);
    installFileTagApplicationControls({
      applicationControls,
      source,
      session,
      tagEditor,
    } as Parameters<typeof installFileTagApplicationControls>[0]);
    const execute = (command: Extract<ApplicationCommand, { type: "file_tags" }>) => {
      const account = session();
      return applicationControls.execute(command, {
        source: source(),
        owner: account,
        current: () => session() === account,
      });
    };
    return { execute, setSession, navigate, request };
  });
}
it("rejects all tag access without the selected admin role", async () => {
  const f = setup();
  f.setSession({ ...owner, account: { ...owner.account, role: "user" } });
  for (const operation of ["list", "add", "picture", "review"] as const)
    await expect(f.execute({ type: "file_tags", operation })).rejects.toThrow("administrator");
  expect(f.request).not.toHaveBeenCalled();
  expect(f.navigate).not.toHaveBeenCalled();
});
it("opens a human review for a secondary administrator without publishing the draft", async () => {
  const f = setup();
  f.setSession({ ...owner, account: { ...owner.account, id: "secondary" } });
  await f.execute({ type: "file_tags", operation: "add", references: [rawReference] });
  await f.execute({
    type: "file_tags",
    operation: "stage",
    edits: [{ reference: rawReference, field: "title", values: ["Edited"] }],
  });
  await expect(f.execute({ type: "file_tags", operation: "review" })).resolves.toMatchObject({
    accepted: true,
    requires_primary_password: true,
  });
  await vi.waitFor(async () =>
    expect(await f.execute({ type: "file_tags", operation: "status" })).toMatchObject({
      review_open: true,
      requires_primary_password: true,
    }),
  );
  expect(f.navigate).toHaveBeenCalledWith(
    { type: "navigate", route: "#/tag-editor" },
    expect.objectContaining({ source: "local" }),
  );
  await expect(f.execute({ type: "file_tags", operation: "cancel_review" })).resolves.toMatchObject(
    {
      review_open: false,
      draft_files: 1,
    },
  );
  expect(f.request.mock.calls.map(([path]) => path)).toEqual([
    "/api/admin/v1/file-tags/read",
    "/api/admin/v1/file-tags/read",
  ]);
});
it("keeps oversized tag data accessible as bounded field pages", async () => {
  const comment = "🎵".repeat(4_000);
  const f = setup(comment);
  await f.execute({ type: "file_tags", operation: "add", references: [rawReference] });
  await expect(f.execute({ type: "file_tags", operation: "list" })).resolves.toMatchObject({
    items: [{ reference, compact: true }],
  });
  const result = await f.execute({
    type: "file_tags",
    operation: "fields",
    reference: rawReference,
    field: "comment",
    limit: 1,
  });
  expect(result).toMatchObject({
    items: [{ version: "original", part: 0, last: false, text: "🎵".repeat(1024) }],
    next_offset: 1,
  });
});
it("returns the original embedded image in chunks tied to the selected account", async () => {
  const f = setup();
  await f.execute({ type: "file_tags", operation: "add", references: [rawReference] });
  await expect(
    f.execute({
      type: "file_tags",
      operation: "pictures",
      references: [rawReference],
    }),
  ).resolves.toMatchObject({ items: [picture] });
  const command = {
    type: "file_tags",
    operation: "picture",
    id: picture.id,
    role: picture.role,
    reference: rawReference,
  } as const;
  const first = await f.execute(command);
  expect(first).toMatchObject({ encoded: "93".repeat(4096), next_offset: 4096 });
  const next = { ...command, offset: 4096 };
  await expect(f.execute(next)).resolves.toMatchObject({ encoded: "93", next_offset: null });
  f.setSession({ ...owner, nativeSession: "replacement" });
  await f.execute({ type: "file_tags", operation: "add", references: [rawReference] });
  await expect(f.execute(next)).rejects.toThrow(/offset 0/);
});
