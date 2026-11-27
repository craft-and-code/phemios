import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import { requestAede, syncAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { parentalStatus } from "./parental-test-fixtures";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
it("restores the administrator catalogue after a supervised local login without reusing the child's projection", async () => {
  const parent: AccountSession = {
    nativeSession: "returned-parent",
    server: "https://fixture.example",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
  };
  const child: AccountSession = {
    ...parent,
    nativeSession: "child-login",
    account: { id: "child", username: "child", role: "user", parental_enabled: true },
  };
  const policy = {
    ...parentalStatus(),
    policy: {
      ...parentalStatus().policy,
      enabled: true,
      blocked_artists: ["artist:restricted"],
      blocked_albums: [],
      blocked_tracks: [],
      hidden_menus: ["analysis" as const],
    },
  };
  let active = parent,
    hold = false,
    finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const desktop = await import("../platform/desktop");
  vi.spyOn(desktop, "loginLocalAccount").mockImplementation(async (name) => {
    active = name === "child" ? child : parent;
    return active;
  });
  vi.mocked(requestAede).mockImplementation(
    async (path, _query, _method, _body, _source, captured) => {
      if (path === "/api/auth/v1/session") return { ...captured?.account, enabled: true };
      if (path === "/api/me/v1/parental") return policy;
      if (path === "/api/v1/status") return { capabilities: [] };
      return { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 };
    },
  );
  vi.mocked(syncAede).mockImplementation(async () => {
    const owner = active;
    if (hold) await pending;
    return {
      server: owner.server,
      accountId: owner.account.id,
      scannedAt: 1,
      artists: [],
      albums: (owner === child ? ["allowed"] : ["restricted", "allowed"]).map((id) => ({
        reference: `release:@phemios/local/${id}`,
        title: id,
        artist: null,
        year: null,
        compilation: false,
        tags: [],
      })),
      ...(owner === child
        ? {
            parentalEnabled: true,
            parentalRevision: policy.revision,
            parentalPolicy: policy.policy,
          }
        : {}),
    };
  });
  const library = mountLibrary();
  await library.enableLocal();
  expect(library.albums().map((row) => row.title)).toEqual(["restricted", "allowed"]);
  await library.switchAccount("local", "", "child", "fictional-passphrase");
  expect(library.localSession()?.account.id).toBe("child");
  expect(library.parental.status()?.policy.hidden_menus).toEqual(["analysis"]);
  expect(library.albums().map((row) => row.title)).toEqual(["allowed"]);
  hold = true;
  const returning = library.switchAccount("local", "", "fixture-admin", "fictional-passphrase");
  try {
    for (let i = 0; i < 100; i++) await Promise.resolve();
    expect(library.localSession()?.account.id).toBe("fixture-admin");
    expect(library.publicSnapshot("local")).toBeUndefined();
    expect(library.albums().some((row) => row.reference.includes(":@phemios/local/"))).toBe(false);
  } finally {
    finish();
    await returning;
  }
  expect(library.parental.status()).toBeUndefined();
  expect(library.albums().map((row) => row.title)).toEqual(["restricted", "allowed"]);
});
