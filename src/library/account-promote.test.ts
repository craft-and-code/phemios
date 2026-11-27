import { afterEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { promoteAccount } from "./account-promote";
import { defaultParentalPolicy } from "./parental-controls";
import type { AccountSession } from "./server";
const owner: AccountSession = {
  server: "https://music.example.invalid",
  nativeSession: "parent-session",
  account: { id: "parent", username: "parent", role: "admin" },
};
const target = { id: "child-owner", username: "listener", role: "user" as const, enabled: true };
const policy = {
  owner: target.id,
  revision: 7,
  locked_by: owner.account.id,
  policy: defaultParentalPolicy("UTC"),
};
const result = { id: target.id, role: "admin", parental_enabled: false };
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
vi.mock("./album-visibility", () => ({ sourceCapabilities: vi.fn() }));
afterEach(() => vi.resetAllMocks());
it("sends one confirmed promotion with the exact owner, session and current policy revision", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue(["account_promotion_v1"]);
  vi.mocked(requestAede).mockResolvedValueOnce(policy).mockResolvedValueOnce(result);
  expect(await promoteAccount(target, "local", owner, () => true)).toBe(true);
  expect(requestAede).toHaveBeenNthCalledWith(
    1,
    "/api/admin/v1/accounts/listener/parental",
    {},
    "GET",
    null,
    "local",
    owner,
  );
  expect(requestAede).toHaveBeenNthCalledWith(
    2,
    "/api/admin/v1/accounts/listener",
    {},
    "PATCH",
    {
      expected_owner: target.id,
      role: "admin",
      clear_parental: true,
      expected_parental_revision: 7,
    },
    "local",
    owner,
  );
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it.each(["capability", "policy", "write"] as const)(
  "retires a confirmed promotion after %s if the source/session/target is replaced",
  async (phase) => {
    let current = true;
    vi.mocked(sourceCapabilities).mockImplementation(async () => {
      if (phase === "capability") current = false;
      return ["account_promotion_v1"];
    });
    vi.mocked(requestAede).mockImplementation(async (_path, _q, method) => {
      if ((phase === "policy" && method === "GET") || (phase === "write" && method === "PATCH"))
        current = false;
      return (method === "GET" ? policy : result) as never;
    });
    expect(await promoteAccount(target, "server", owner, () => current)).toBe(false);
    expect(vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH")).toHaveLength(
      phase === "write" ? 1 : 0,
    );
  },
);
it("refuses older engines, a changed owner and another administrator's lock without a role write", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue([]);
  await expect(promoteAccount(target, "local", owner, () => true)).rejects.toThrow(/Aède/);
  vi.mocked(sourceCapabilities).mockResolvedValue(["account_promotion_v1"]);
  for (const snapshot of [
    { ...policy, owner: "replacement" },
    { ...policy, locked_by: "another-parent" },
  ]) {
    vi.mocked(requestAede).mockResolvedValueOnce(snapshot);
    await expect(promoteAccount(target, "local", owner, () => true)).rejects.toThrow();
  }
  expect(vi.mocked(requestAede).mock.calls.every((call) => call[2] === "GET")).toBe(true);
});
it("retains a refused confirmation and refuses an incomplete success response", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue(["account_promotion_v1"]);
  vi.mocked(requestAede)
    .mockResolvedValueOnce(policy)
    .mockRejectedValueOnce(Error("Policy changed"));
  await expect(promoteAccount(target, "local", owner, () => true)).rejects.toThrow(
    "Policy changed",
  );
  vi.mocked(requestAede)
    .mockResolvedValueOnce(policy)
    .mockResolvedValueOnce({ id: target.id, role: "user" });
  await expect(promoteAccount(target, "local", owner, () => true)).rejects.toThrow(/confirmée/);
});
