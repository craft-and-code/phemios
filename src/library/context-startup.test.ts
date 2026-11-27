import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import * as desktop from "../platform/desktop";

vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});

it("keeps session restoration pending until the first local annotations arrive", async () => {
  const account = {
    nativeSession: "restored-local-session",
    server: "https://fixture.example",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
  };
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  vi.spyOn(desktop, "cachedAede").mockResolvedValue(null);
  vi.mocked(desktop.restoreAedeSession).mockImplementation(async (source) =>
    source === "local" ? account : undefined,
  );
  let finish!: (value: unknown) => void;
  vi.mocked(desktop.requestAede).mockImplementation(
    async (path, _query, _method, _body, _source, captured) => {
      if (path === "/api/auth/v1/session") return { ...captured?.account, enabled: true };
      if (path === "/api/me/v1/annotations")
        return new Promise((resolve) => {
          finish = resolve;
        });
      return {};
    },
  );
  const library = mountLibrary();
  expect(library.restoringSessions()).toBe(true);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(library.localSession()).toBe(account);
  expect(library.restoringSessions()).toBe(true);
  const reference = "release:@phemios/local/example-edition";
  finish({
    items: [{ reference, tags: ["Live"], loved: false, note: null, rating: null }],
    total: 1,
    scanned_at: 1,
    offset: 0,
    limit: 200,
  });
  await vi.waitFor(() => expect(library.restoringSessions()).toBe(false));
  expect(library.annotations[reference]?.tags).toEqual(["Live"]);
});

it("waits for interactive local login at startup instead of retrying the retired automatic administrator", async () => {
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  vi.spyOn(desktop, "cachedAede").mockResolvedValue(null);
  vi.mocked(desktop.restoreAedeSession).mockResolvedValue(undefined);
  vi.spyOn(desktop, "localStatus").mockResolvedValue({
    enabled: true,
    running: false,
    interactive_login: true,
    roots: [],
    keys: { fanart: false, acoustid: false },
  });
  const library = mountLibrary();
  await vi.waitFor(() => expect(library.restoringSessions()).toBe(false));
  expect(desktop.startLocal).not.toHaveBeenCalled();
  expect(library.localSession()).toBeUndefined();
  expect(library.error()).toBe("");
});

it("authenticates a stopped initialized engine before loading personal data without opening Settings", async () => {
  const account = {
    nativeSession: "cold-home-login",
    server: "https://fixture.example",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" as const },
  };
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  vi.spyOn(desktop, "cachedAede").mockResolvedValue(null);
  vi.mocked(desktop.restoreAedeSession).mockResolvedValue(undefined);
  vi.spyOn(desktop, "localStatus").mockResolvedValue({
    enabled: true,
    running: false,
    interactive_login: true,
    roots: [],
    keys: { fanart: false, acoustid: false },
  });
  vi.spyOn(desktop, "loginLocalAccount").mockResolvedValue(account);
  vi.mocked(desktop.requestAede).mockImplementation(
    async (path, _query, _method, _body, _source, held) => {
      if (path === "/api/auth/v1/session") return { ...held?.account, enabled: true };
      if (path === "/api/v1/status") return { capabilities: [] };
      if (path === "/api/me/v1/settings") return { values: {} };
      return { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 };
    },
  );
  const library = mountLibrary();
  await vi.waitFor(() => expect(library.restoringSessions()).toBe(false));
  expect(desktop.startLocal).not.toHaveBeenCalled();
  expect(desktop.requestAede).not.toHaveBeenCalled();
  await library.switchAccount("local", "", "fixture-admin", "fictional-existing-password");
  expect(desktop.loginLocalAccount).toHaveBeenCalledWith(
    "fixture-admin",
    "fictional-existing-password",
  );
  expect(library.localSession()).toBe(account);
  expect(library.source()).toBe("local");
  expect(desktop.syncAede).toHaveBeenCalled();
});

it("enters a pristine local installation through the generated administrator without asking for a password", async () => {
  const account = {
    nativeSession: "automatic-session",
    server: "https://fixture.example",
    account: { id: "local", username: "phemios-local", role: "admin" as const },
  };
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  vi.spyOn(desktop, "cachedAede").mockResolvedValue(null);
  vi.mocked(desktop.restoreAedeSession).mockResolvedValue(undefined);
  vi.spyOn(desktop, "localStatus").mockResolvedValue({
    enabled: true,
    running: false,
    interactive_login: false,
    roots: [],
    keys: { fanart: false, acoustid: false },
  });
  vi.mocked(desktop.startLocal).mockResolvedValue(account);
  vi.mocked(desktop.requestAede).mockImplementation(async (path, _q, _m, _b, _s, owner) => {
    if (path === "/api/auth/v1/session") return { ...owner?.account, enabled: true };
    if (path === "/api/v1/status") return { capabilities: [] };
    if (path === "/api/me/v1/settings") return { values: {} };
    return { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 };
  });
  const library = mountLibrary();
  await vi.waitFor(() => expect(library.restoringSessions()).toBe(false));
  expect(desktop.startLocal).toHaveBeenCalledOnce();
  expect(library.localSession()).toBe(account);
  expect(library.session()).toBe(account);
  expect(library.error()).toBe("");
});
