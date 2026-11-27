import { changeAccountForSession } from "./account-password";
import { localPlayerCommand } from "./local-player-control";
import type { useLibrary } from "./context";
import { sourceCapabilities } from "./album-visibility";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { patchAccount, revokeAccountSessions } from "./account-edit";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
const owner: AccountSession = {
  nativeSession: "administrator-login",
  server: "https://music.example.invalid",
  account: { id: "operator", username: "operator", role: "admin" },
};
const target = { id: "selected-owner", username: "listener", role: "user" as const, enabled: true };
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
vi.mock("./album-visibility", () => ({ sourceCapabilities: vi.fn() }));
beforeEach(() => vi.mocked(sourceCapabilities).mockResolvedValue(["account_revocation_v1"]));
afterEach(() => vi.resetAllMocks());
it.each(["patch", "revoke"] as const)(
  "does not %s an account which reused the selected login name",
  async (operation) => {
    let changed = false;
    vi.mocked(requestAede).mockImplementation(async (_path, _query, _method, raw) => {
      const body = raw as { expected_owner?: string } | null;
      // Aede permits legacy name-only calls; a captured owner must match before writing.
      if (body?.expected_owner !== undefined && body.expected_owner !== "replacement-owner")
        throw Error("Account changed; reload before editing");
      changed = true;
      return null;
    });
    const work =
      operation === "patch"
        ? patchAccount(target, { enabled: false }, "server", owner)
        : revokeAccountSessions(target, "server", owner);
    await expect(work).rejects.toThrow("Account changed");
    expect(changed).toBe(false);
  },
);
it.each(["local", "server"] as const)(
  "retains the exact target and administrator session for %s edits",
  async (source) => {
    vi.mocked(requestAede).mockResolvedValue(null);
    await patchAccount(target, { username: "renamed", enabled: false }, source, owner);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/admin/v1/accounts/listener",
      {},
      "PATCH",
      { username: "renamed", enabled: false, expected_owner: target.id },
      source,
      owner,
    );
    await revokeAccountSessions(target, source, owner);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/admin/v1/accounts/listener/sessions",
      {},
      "DELETE",
      { expected_owner: target.id },
      source,
      owner,
    );
  },
);

it("refuses unconfirmed revocation on older servers instead of reverting to a login name", async () => {
  vi.mocked(sourceCapabilities).mockResolvedValue([]);
  vi.mocked(requestAede).mockResolvedValue(null);
  await expect(revokeAccountSessions(target, "server", owner)).rejects.toThrow(/Aède/);
  expect(requestAede).not.toHaveBeenCalled();
});

it.each(["patch", "revoke"] as const)(
  "retires the active login and MCP admission after its own successful %s",
  async (operation) => {
    let current: AccountSession | undefined = owner;
    let credentialRevoked = false;
    vi.mocked(requestAede).mockImplementation(async () => {
      credentialRevoked = true;
      return null;
    });
    const disconnect = vi.fn(async () => {
      current = undefined;
    });
    const ownAccount = {
      ...target,
      id: owner.account.id,
      username: owner.account.username,
      role: "admin" as const,
    };
    expect(
      await changeAccountForSession({
        targetOwner: ownAccount.id,
        session: () => current,
        change: (captured) =>
          operation === "patch"
            ? patchAccount(ownAccount, { role: "user" }, "server", captured)
            : revokeAccountSessions(ownAccount, "server", captured),
        disconnect,
      }),
    ).toBe(true);
    expect(credentialRevoked).toBe(true);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(current).toBeUndefined();
    const library = {
      source: () => "server",
      session: () => current,
      accountChanging: () => false,
      parental: { available: () => true },
    } as unknown as ReturnType<typeof useLibrary>;
    await expect(
      localPlayerCommand(library, owner, () => true, { action: "status" }),
    ).rejects.toThrow("account changed");
  },
);

it("retires an MCP album lookup still pending when the active account revokes itself", async () => {
  let current: AccountSession | undefined = owner,
    finish!: (value: unknown) => void;
  const startReference = vi.fn(async () => {});
  vi.mocked(requestAede).mockImplementation(async (path) => {
    if (path === "/api/v1/status") return { capabilities: ["global_search_v1"] };
    if (path === "/api/me/v1/global-search")
      return new Promise((resolve) => {
        finish = resolve;
      });
    return null;
  });
  const library = {
    source: () => "server",
    session: () => current,
    accountChanging: () => false,
    parental: { available: () => true },
    player: { busy: () => false, transportRevision: () => 0, startReference },
  } as unknown as ReturnType<typeof useLibrary>;
  const pending = localPlayerCommand(library, owner, () => true, {
    action: "play",
    query: "Example Album",
  });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(finish).toBeTypeOf("function");
  await changeAccountForSession({
    targetOwner: owner.account.id,
    session: () => current,
    change: (captured) =>
      revokeAccountSessions(
        { ...target, id: owner.account.id, username: owner.account.username, role: "admin" },
        "server",
        captured,
      ),
    disconnect: async () => {
      current = undefined;
    },
  });
  finish({
    q: "Example Album",
    kind: "albums",
    scanned_at: 1,
    catalog_revision: "fixture",
    groups: {
      albums: {
        offset: 0,
        limit: 2,
        total: 1,
        items: [
          {
            title: "Example Album",
            detail: "Example Artist",
            reference: "release:@phemios/server/example",
            release: null,
          },
        ],
      },
    },
  });
  await expect(pending).rejects.toThrow("account changed");
  expect(startReference).not.toHaveBeenCalled();
});
