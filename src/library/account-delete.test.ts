import { afterEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { deleteAccount } from "./account-delete";
import type { AccountSession } from "./server";
const owner: AccountSession = {
  server: "https://music.example.invalid",
  nativeSession: "operator-session",
  account: { id: "operator", username: "operator", role: "admin" },
};
const target = { id: "listener-owner", username: "listener", role: "user" as const, enabled: true };
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
vi.mock("./album-visibility", () => ({ sourceCapabilities: vi.fn() }));
afterEach(() => vi.resetAllMocks());
it("sends the exact confirmed owner and native session, and propagates a refusal", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue(["account_deletion_v1"]);
  vi.mocked(requestAede).mockResolvedValue(null);
  expect(await deleteAccount(target, "local", owner, () => true)).toBe(true);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/admin/v1/accounts/listener",
    {},
    "DELETE",
    { expected_owner: "listener-owner" },
    "local",
    owner,
  );
  vi.mocked(requestAede).mockRejectedValueOnce(new Error("Account changed"));
  await expect(deleteAccount(target, "local", owner, () => true)).rejects.toThrow(
    "Account changed",
  );
});
it("never sends deletion after the confirming session or target retires during capability lookup", async () => {
  let current = true;
  vi.mocked(sourceCapabilities).mockImplementation(async () => {
    current = false;
    return ["account_deletion_v1"];
  });
  expect(await deleteAccount(target, "server", owner, () => current)).toBe(false);
  expect(requestAede).not.toHaveBeenCalled();
});
it("refuses unsupported engines, active accounts, managed accounts and other supervisors' locks", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue([]);
  await expect(deleteAccount(target, "local", owner, () => true)).rejects.toThrow("Aède");
  for (const account of [
    { ...target, id: owner.account.id },
    { ...target, username: "phemios-local" },
    { ...target, parental_locked_by: "another-admin" },
  ])
    await expect(deleteAccount(account, "local", owner, () => true)).rejects.toThrow();
  expect(requestAede).not.toHaveBeenCalled();
});
