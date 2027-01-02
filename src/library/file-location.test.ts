import { expect, it, vi } from "vitest";
import { localFileTarget, revealFile } from "./file-location";
import type { AccountSession } from "./server";

const track = "track:@phemios/local/opening";
const session = (role: AccountSession["account"]["role"]): AccountSession => ({
  server: "http://127.0.0.1:8787",
  account: { id: "listener", username: "listener", role },
  nativeSession: "local-session",
});

it("admits only a local track and an unrestricted native user or admin", () => {
  const owner = session("user");
  expect(localFileTarget(track, owner)).toEqual({ reference: track, owner });
  expect(localFileTarget(track, session("admin"))).toBeDefined();
  expect(localFileTarget("track:@phemios/server/opening", owner)).toBeUndefined();
  expect(localFileTarget(null, owner)).toBeUndefined();
  expect(localFileTarget(track, undefined)).toBeUndefined();
  expect(localFileTarget(track, session("auditor"))).toBeUndefined();
  expect(localFileTarget(track, { server: owner.server, account: owner.account })).toBeUndefined();
  expect(
    localFileTarget(track, { ...owner, account: { ...owner.account, parental_enabled: true } }),
  ).toBeUndefined();
});

const file = { id: `folder-${"a".repeat(32)}.616263`, directory: false };

function host() {
  let current = true;
  const reveal = vi.fn(async () => {});
  const read = vi.fn(async (): Promise<unknown> => file);
  return { read, reveal, current: () => current, retire: () => (current = false) };
}

it("looks up the track directly and hands over only the engine's file selector", async () => {
  const view = host();
  await revealFile(track, view);
  expect(view.read).toHaveBeenCalledExactlyOnceWith("/api/me/v1/folders", { ref: track });
  expect(view.reveal).toHaveBeenCalledExactlyOnceWith(file.id);
});

it("does not start a retired request or reveal a result after the account changes", async () => {
  const retired = host();
  retired.retire();
  await revealFile(track, retired);
  expect(retired.read).not.toHaveBeenCalled();
  expect(retired.reveal).not.toHaveBeenCalled();

  const pending = host();
  pending.read.mockImplementation(async () => {
    pending.retire();
    return file;
  });
  await revealFile(track, pending);
  expect(pending.read).toHaveBeenCalledTimes(1);
  expect(pending.reveal).not.toHaveBeenCalled();
});

it("reports a missing file without opening anything", async () => {
  const missing = host();
  missing.read.mockImplementation(async () => {
    throw new Error("Rescannez la bibliothèque.");
  });
  await expect(revealFile(track, missing)).rejects.toThrow("Rescannez");
  expect(missing.reveal).not.toHaveBeenCalled();
});

it.each([
  null,
  { path: "/example.flac" },
  { ...file, directory: true },
  { ...file, id: "/example.flac" },
])("rejects an invalid file selector %j", async (location) => {
  const view = host();
  view.read.mockResolvedValue(location);
  await expect(revealFile(track, view)).rejects.toThrow("incohérente");
  expect(view.reveal).not.toHaveBeenCalled();
});
