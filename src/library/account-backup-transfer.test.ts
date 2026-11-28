import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { AccountSession } from "./server";
import { canRestoreAccount, createAccountBackupTransfer } from "./account-backup-transfer";
function fixture() {
  const initial: AccountSession = {
    nativeSession: "alice-login",
    server: "https://fixture.example",
    account: { id: "alice", username: "Alice", role: "user" },
  };
  const [owner, setOwner] = createSignal<AccountSession | undefined>(initial);
  const port = {
    require: vi.fn(async () => {}),
    export: vi.fn(async () => true),
    preview: vi.fn(async (): Promise<unknown> => ({
      ticket: 3,
      kind: "account",
      summary: { annotations: 2, playlists: 0, collections: 0, physical_items: 0, photos: 0 },
    })),
    apply: vi.fn(async () => ({ applied: true, reconnect_required: false })),
    cancel: vi.fn(async () => {}),
    applied: vi.fn(async () => {}),
  };
  let dispose!: () => void;
  const transfer = createRoot((stop) => {
    dispose = stop;
    return createAccountBackupTransfer({ ...port, source: () => "local", owner });
  });
  return { transfer, port, initial, setOwner, dispose };
}
it("requires an immutable account-only preview and explicit confirmation before restoration", async () => {
  const view = fixture();
  await view.transfer.restore();
  expect(view.port.apply).not.toHaveBeenCalled();
  await view.transfer.examine();
  expect(view.transfer.preview()?.ticket).toBe(3);
  await view.transfer.restore();
  expect(view.port.apply).not.toHaveBeenCalled();
  view.transfer.askRestore();
  await view.transfer.restore();
  expect(view.port.apply).toHaveBeenCalledWith("local", view.initial, 3);
  expect(view.port.applied).toHaveBeenCalledWith("local");
  view.dispose();
});
it("retires a delayed dialog and its restoration authority on account replacement", async () => {
  const view = fixture();
  let finish!: (value: unknown) => void;
  view.port.preview.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = view.transfer.examine();
  await Promise.resolve();
  view.setOwner({
    ...view.initial,
    nativeSession: "bob-login",
    account: { id: "bob", username: "Bob", role: "user" },
  });
  finish({ ticket: 3, kind: "account", summary: {} });
  await pending;
  expect(view.transfer.preview()).toBeNull();
  expect(view.transfer.error()).toBe("");
  view.transfer.askRestore();
  await view.transfer.restore();
  expect(view.port.apply).not.toHaveBeenCalled();
  view.dispose();
});
it("allows auditors to export their own data and refuses import before a file dialog", async () => {
  const view = fixture();
  view.setOwner({ ...view.initial, account: { ...view.initial.account, role: "auditor" } });
  await view.transfer.export();
  await view.transfer.examine();
  expect(view.port.export).toHaveBeenCalledTimes(1);
  expect(view.port.preview).not.toHaveBeenCalled();
  view.dispose();
});
it("rejects an installation archive preview and retires consent on same-account relogin", async () => {
  const view = fixture();
  view.port.preview.mockResolvedValueOnce({ ticket: 4, kind: "backup", summary: {} });
  await view.transfer.examine();
  expect(view.transfer.preview()).toBeNull();
  expect(view.transfer.error()).not.toBe("");
  await view.transfer.examine();
  view.transfer.askRestore();
  view.setOwner({ ...view.initial, nativeSession: "new-alice-login" });
  await view.transfer.restore();
  expect(view.port.apply).not.toHaveBeenCalled();
  view.dispose();
});

it("requires catalogue, radio, podcast, video and external transports to stop before replacement", () => {
  expect(canRestoreAccount(["idle", "stopped", "ended", "error"], false)).toBe(true);
  for (const phase of ["playing", "paused", "connecting", "loading", "buffering"])
    for (let source = 0; source < 4; source++) {
      const phases = ["idle", "idle", "idle", "idle"];
      phases[source] = phase;
      expect(canRestoreAccount(phases, false)).toBe(false);
    }
  expect(canRestoreAccount(["idle"], true)).toBe(false);
});
