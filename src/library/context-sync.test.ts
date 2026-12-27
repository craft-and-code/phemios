import { withTurkishLoginLocale } from "./login-locale-test-fixtures";
import { localPlayerCommand } from "./local-player-control";
import { createEffect, createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { mountLibrary, disposeLibrary } from "./context-test-fixtures";
import {
  loginAede,
  initializeLocalAccount,
  startLocal,
  syncAede,
  restoreAedeSession,
  requestAede,
  setRequestSource,
  logoutAede,
  stopLocal,
} from "../platform/desktop";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});

it.each([
  ["server", "logout"],
  ["server", "dispose"],
  ["server", "continue"],
  ["local", "logout"],
  ["local", "dispose"],
  ["local", "continue"],
] as const)(
  "admits %s catalogue synchronization only while preparation remains current (%s)",
  async (source, retirement) => {
    const library = mountLibrary();
    expect(library).toBeDefined();
    if (source === "server")
      await library.connect("https://fixture.example", "fixture-admin", "fixture");
    else await library.enableLocal();
    expect(syncAede).toHaveBeenCalledTimes(1);
    const firstSync = library.lastSynchronizedAt(source);
    expect(firstSync).toBe(Date.now());
    expect(library.lastSynchronizedAt(source === "local" ? "server" : "local")).toBeUndefined();
    vi.mocked(syncAede).mockClear();
    let finish!: () => void;
    vi.spyOn(library.parental, "refresh").mockReturnValueOnce(
      new Promise<undefined>((resolve) => {
        finish = () => resolve(undefined);
      }),
    );
    const pending = library.sync(source);
    try {
      expect(library.busy()).toBe(true);
      if (retirement === "dispose") disposeLibrary();
      else if (retirement === "logout") {
        if (source === "server") await library.disconnect();
        else await library.disableLocal();
      }
      vi.setSystemTime(Date.now() + 1000);
      finish();
      await pending;
      expect(syncAede).toHaveBeenCalledTimes(retirement === "continue" ? 1 : 0);
      if (retirement !== "dispose")
        expect(library.lastSynchronizedAt(source)).toBe(
          retirement === "continue" ? Date.now() : undefined,
        );
      if (retirement !== "dispose") {
        expect(library.busy()).toBe(false);
        vi.mocked(syncAede).mockClear();
        if (retirement === "logout") {
          if (source === "server")
            await library.connect("https://fixture.example", "fixture-admin", "fixture");
          else await library.enableLocal();
        } else await library.sync(source);
        expect(syncAede).toHaveBeenCalledExactlyOnceWith(source);
        expect(library.busy()).toBe(false);
      }
    } finally {
      finish();
      await pending;
    }
  },
);

it.each(["accepted", "conflict"] as const)(
  "does not resume login stages after provider disposal (%s)",
  async (outcome) => {
    const library = mountLibrary();
    const owner = {
      nativeSession: "late-login-session",
      server: "https://fixture.example",
      account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
    };
    let finish!: () => void;
    vi.mocked(loginAede).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          finish = () =>
            outcome === "accepted"
              ? resolve(owner)
              : reject(new Error("Déconnectez la session active avant de changer de compte."));
        }),
    );
    vi.mocked(restoreAedeSession).mockResolvedValue(owner);
    const pending = library.connect(owner.server, owner.account.username, "fixture");
    disposeLibrary();
    expect(vi.getTimerCount()).toBe(0);
    finish();
    await pending;
    expect(vi.getTimerCount()).toBe(0);
    expect(library.serverSession()).toBeUndefined();
    expect(library.connected()).toBe(false);
    expect(restoreAedeSession).not.toHaveBeenCalled();
    expect(syncAede).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(45000);
    expect(requestAede).not.toHaveBeenCalled();
  },
);
it("does not publish a late local login or change routing after provider disposal", async () => {
  const library = mountLibrary();
  let finish!: () => void;
  vi.mocked(startLocal).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({
            nativeSession: "late-local-session",
            server: "https://fixture.example",
            account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
          });
      }),
  );
  const pending = library.enableLocal();
  disposeLibrary();
  vi.mocked(setRequestSource).mockClear();
  finish();
  await pending;
  expect(setRequestSource).not.toHaveBeenCalled();
  expect(library.localSession()).toBeUndefined();
  expect(syncAede).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("does not start replacement authentication after disposed logout preparation", async () => {
  const library = mountLibrary();
  await library.connect("https://fixture.example", "fixture-admin", "fixture");
  vi.mocked(loginAede).mockClear();
  vi.mocked(syncAede).mockClear();
  let finish!: () => void;
  vi.mocked(logoutAede).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = library.connect("https://replacement.example", "other-admin", "fixture");
  disposeLibrary();
  finish();
  await pending;
  expect(loginAede).not.toHaveBeenCalled();
  expect(syncAede).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("does not change routing when local shutdown finishes after provider disposal", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  expect(library.source()).toBe("local");
  let finish!: () => void;
  vi.mocked(stopLocal).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = library.disableLocal();
  disposeLibrary();
  vi.mocked(setRequestSource).mockClear();
  finish();
  await pending;
  expect(setRequestSource).not.toHaveBeenCalled();
});

it("still restores process ownership and stops polling when an active recovery context is disposed", async () => {
  const library = mountLibrary();
  const owner = {
    nativeSession: "existing-session",
    server: "https://fixture.example",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
  };
  vi.mocked(loginAede).mockRejectedValueOnce(
    new Error("Déconnectez la session active avant de changer de compte."),
  );
  vi.mocked(restoreAedeSession).mockResolvedValueOnce(owner);
  await library.connect(owner.server, owner.account.username, "fixture");
  expect(restoreAedeSession).toHaveBeenCalledExactlyOnceWith("server");
  expect(library.serverSession()).toBe(owner);
  expect(library.connected()).toBe(true);
  const initialSessionReads = vi
    .mocked(requestAede)
    .mock.calls.filter(([path]) => path === "/api/auth/v1/session");
  expect(initialSessionReads.length).toBeGreaterThan(0);
  for (const [, , , , source, captured] of initialSessionReads) {
    expect(source).toBe("server");
    expect(captured).toBe(owner);
  }
  disposeLibrary();
  await vi.advanceTimersByTimeAsync(45000);
  expect(vi.getTimerCount()).toBe(0);
  expect(
    vi.mocked(requestAede).mock.calls.filter(([path]) => path === "/api/auth/v1/session"),
  ).toEqual(initialSessionReads);
});

it.each([false, true])(
  "keeps a reconnected local session when an earlier shutdown replies (failed=%s)",
  async (failed) => {
    const library = mountLibrary();
    await library.enableLocal();
    let finish!: () => void;
    vi.mocked(stopLocal).mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = () => (failed ? reject(new Error("obsolete local shutdown")) : resolve());
        }),
    );
    const pending = library.disableLocal();
    expect(library.localSession()).toBeUndefined();
    const replacement = {
      nativeSession: "replacement-local-session",
      server: "https://fixture.example",
      account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
    };
    vi.mocked(startLocal).mockResolvedValueOnce(replacement);
    await library.enableLocal();
    expect(library.localSession()).toBe(replacement);
    const message = library.error();
    vi.mocked(setRequestSource).mockClear();
    finish();
    await pending;
    expect(library.localSession()).toBe(replacement);
    expect(library.source()).toBe("local");
    expect(setRequestSource).not.toHaveBeenCalled();
    expect(library.error()).toBe(message);
    expect(library.busy()).toBe(false);
  },
);

it("keeps the current local shutdown failure visible", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  vi.mocked(stopLocal).mockRejectedValueOnce(new Error("current local shutdown failed"));
  await library.disableLocal();
  expect(library.localSession()).toBeUndefined();
  expect(library.error()).toBe("current local shutdown failed");
  await library.disableLocal();
  expect(library.error()).toBe("");
});

it.each([
  ["server", "policy"],
  ["server", "catalogue"],
  ["local", "policy"],
  ["local", "catalogue"],
] as const)("retires a stopped %s catalogue reload at the %s stage", async (source, stage) => {
  const library = mountLibrary();
  if (source === "server")
    await library.connect("https://fixture.example", "fixture-admin", "fixture");
  else await library.enableLocal();
  vi.mocked(syncAede).mockClear();
  const before = library.publicSnapshot(source);
  let finish!: () => void;
  if (stage === "policy") {
    vi.spyOn(library.parental, "refresh").mockReturnValueOnce(
      new Promise<undefined>((done) => {
        finish = () => done(undefined);
      }),
    );
  } else {
    const raw = await syncAede(source);
    vi.mocked(syncAede).mockClear();
    vi.mocked(syncAede).mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = () => done(raw);
        }),
    );
  }
  const controller = new AbortController(),
    pending = library.sync(source, controller.signal);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(library.busy()).toBe(true);
  controller.abort();
  finish();
  await pending;
  expect(syncAede).toHaveBeenCalledTimes(stage === "policy" ? 0 : 1);
  expect(library.publicSnapshot(source)).toBe(before);
  expect(library.busy()).toBe(false);
  expect(library.error()).toBe("");
});

it("publishes personalized local credentials with the same owner after native initialization", async () => {
  const original = {
    nativeSession: "bootstrap-session",
    server: "https://fixture.example",
    account: { id: "local", username: "phemios-local", role: "admin" as const },
  };
  vi.mocked(startLocal).mockResolvedValueOnce(original);
  vi.mocked(syncAede).mockResolvedValue({
    server: original.server,
    accountId: "local",
    scannedAt: 1,
    artists: [],
    albums: [],
  });
  const library = mountLibrary();
  await library.enableLocal();
  const initialized = {
    ...original,
    nativeSession: "personal-session",
    account: { ...original.account, username: "operator" },
  };
  vi.mocked(initializeLocalAccount).mockResolvedValueOnce(initialized);
  await library.initializeLocalAccount("operator", "fictional personal passphrase");
  expect(initializeLocalAccount).toHaveBeenCalledWith(
    "operator",
    "fictional personal passphrase",
    original,
  );
  expect(library.localSession()).toEqual(initialized);
  expect(library.localSession()?.account.id).toBe("local");
  expect(library.source()).toBe("local");
});
it("ignores a late initialization acknowledgement after local logout", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  let finish!: (value: unknown) => void;
  vi.mocked(initializeLocalAccount).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve as typeof finish;
      }),
  );
  const pending = library.initializeLocalAccount("operator", "fictional personal passphrase");
  for (let tick = 0; tick < 20; tick++) await Promise.resolve();
  await library.disableLocal();
  finish({
    nativeSession: "late-personal-session",
    server: "https://fixture.example",
    account: { id: "local", username: "operator", role: "admin" },
  });
  await pending;
  expect(library.localSession()).toBeUndefined();
});

it.each(["initialize", "switch"] as const)(
  "admits only one account transition while playback is stopping (%s)",
  async (kind) => {
    const library = mountLibrary();
    await library.enableLocal();
    const original = library.localSession()!;
    vi.mocked(initializeLocalAccount).mockResolvedValue({
      ...original,
      nativeSession: "personal",
      account: { ...original.account, username: "operator" },
    });
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const stop = vi.spyOn(library.player, "action").mockImplementation(async () => {
      await gate;
      return true;
    });
    const change = () =>
      kind === "initialize"
        ? library.initializeLocalAccount("operator", "fictional personal passphrase")
        : library.switchAccount(
            "server",
            original.server,
            "fixture-admin",
            "fictional personal passphrase",
          );
    const first = change().then(
      () => "accepted",
      (e) => String(e),
    );
    const second = change().then(
      () => "accepted",
      (e) => String(e),
    );
    for (let i = 0; i < 30; i++) await Promise.resolve();
    const stops = stop.mock.calls.length;
    finish();
    const [a, b] = await Promise.all([first, second]);
    expect(stops).toBe(1);
    expect(a).toBe("accepted");
    expect(b).toMatch(/operation.*in progress/);
  },
);

it("releases account-transition admission after media shutdown fails", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  const original = library.localSession();
  const stop = vi
    .spyOn(library.player, "action")
    .mockRejectedValueOnce(Error("Cannot stop output"));
  await expect(
    library.switchAccount(
      "server",
      "https://fixture.example",
      "fixture-admin",
      "fictional personal passphrase",
    ),
  ).rejects.toThrow("Cannot stop output");
  expect(library.busy()).toBe(false);
  expect(library.localSession()).toBe(original);
  stop.mockResolvedValue(true);
  await expect(
    library.switchAccount(
      "server",
      "https://fixture.example",
      "fixture-admin",
      "fictional personal passphrase",
    ),
  ).resolves.toBeUndefined();
});

it("keeps the account transition busy until credential admission starts", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  let reserved = false,
    earlyUnlock = false;
  const dispose = createRoot((dispose) => {
    createEffect(() => {
      const busy = library.busy();
      if (busy) reserved = true;
      else if (reserved && vi.mocked(loginAede).mock.calls.length === 0) earlyUnlock = true;
    });
    return dispose;
  });
  try {
    await library.switchAccount(
      "server",
      "https://fixture.example",
      "fixture-admin",
      "fictional personal passphrase",
    );
    expect(earlyUnlock).toBe(false);
    expect(loginAede).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

it.each(["success", "failure"] as const)(
  "ignores a server login acknowledgement after logout (%s)",
  async (outcome) => {
    const library = mountLibrary();
    let finish!: (value: unknown) => void, fail!: (reason: Error) => void;
    vi.mocked(loginAede).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          finish = resolve as typeof finish;
          fail = reject;
        }),
    );
    const pending = library.connect(
      "https://fixture.example",
      "late-user",
      "fictional personal passphrase",
    );
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await library.disconnect();
    if (outcome === "success")
      finish({
        nativeSession: "retired-login",
        server: "https://fixture.example",
        account: { id: "retired", username: "late-user", role: "user" },
      });
    else fail(Error("Old login failed"));
    await pending;
    expect(library.serverSession()).toBeUndefined();
    expect(library.error()).toBe("");
    expect(library.busy()).toBe(false);
  },
);

it("does not restart a cancelled server login after the previous logout completes", async () => {
  const library = mountLibrary();
  await library.connect(
    "https://fixture.example",
    "fixture-admin",
    "fictional personal passphrase",
  );
  vi.mocked(loginAede).mockClear();
  let finish!: () => void;
  vi.mocked(logoutAede).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = library.connect(
    "https://other.example",
    "other-user",
    "fictional personal passphrase",
  );
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await library.disconnect();
  finish();
  await pending;
  expect(loginAede).not.toHaveBeenCalled();
  expect(library.serverSession()).toBeUndefined();
});
it("does not restore a native session after its connection attempt was cancelled", async () => {
  const library = mountLibrary();
  vi.mocked(loginAede).mockRejectedValueOnce(
    Error("Disconnect the active session before switching accounts."),
  );
  let finish!: (value: unknown) => void;
  vi.mocked(restoreAedeSession).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve as typeof finish;
      }),
  );
  const pending = library.connect(
    "https://fixture.example",
    "fixture-admin",
    "fictional personal passphrase",
  );
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(finish).toBeTypeOf("function");
  await library.disconnect();
  finish({
    nativeSession: "retired-recovery",
    server: "https://fixture.example",
    account: { id: "retired", username: "fixture-admin", role: "admin" },
  });
  await pending;
  expect(library.serverSession()).toBeUndefined();
  expect(library.error()).toBe("");
});
it.each(["disconnect", "disableLocal", "initialize", "switch"] as const)(
  "a disposed interface cannot invoke native account/media actions (%s)",
  async (action) => {
    const library = mountLibrary();
    await library.enableLocal();
    disposeLibrary();
    vi.mocked(logoutAede).mockClear();
    vi.mocked(stopLocal).mockClear();
    const stop = vi.spyOn(library.player, "action").mockResolvedValue(true);
    const pending =
      action === "disconnect"
        ? library.disconnect()
        : action === "disableLocal"
          ? library.disableLocal()
          : action === "initialize"
            ? library.initializeLocalAccount("operator", "fictional personal passphrase")
            : library.switchAccount(
                "server",
                "https://fixture.example",
                "fixture-admin",
                "fictional personal passphrase",
              );
    await pending.catch(() => {});
    expect(logoutAede).not.toHaveBeenCalled();
    expect(stopLocal).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  },
);

it("exposes account-transition status and refuses MCP actions through the real library", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  const owner = library.session()!;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(library.player, "action").mockImplementation(async () => {
    await gate;
    return true;
  });
  const pending = library.switchAccount(
    "server",
    "https://fixture.example",
    "fixture-admin",
    "fictional personal passphrase",
  );
  try {
    expect(library.accountChanging()).toBe(true);
    expect(
      await localPlayerCommand(library, owner, () => true, { action: "status" }),
    ).toMatchObject({ account_changing: true });
    await expect(
      localPlayerCommand(library, owner, () => true, {
        action: "application",
        command: { type: "volume", value: 0.5 },
      }),
    ).rejects.toThrow(/transition/);
  } finally {
    finish();
    await pending;
  }
  expect(library.accountChanging()).toBe(false);
});

it.each(["local", "server"] as const)(
  "does not resume a %s account switch after logout during media shutdown",
  async (target) => {
    const desktop = await import("../platform/desktop");
    const loginLocal = vi.spyOn(desktop, "loginLocalAccount").mockResolvedValue({
      nativeSession: "unexpected-login",
      server: "https://fixture.example",
      account: { id: "replacement", username: "fixture-admin", role: "admin" },
    });
    const library = mountLibrary();
    if (target === "local") await library.enableLocal();
    else await library.connect("https://fixture.example", "fixture-admin", "fictional password");
    vi.mocked(loginAede).mockClear();
    let finish!: () => void;
    const stopping = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const stop = vi.spyOn(library.player, "action").mockImplementation(async () => {
      await stopping;
      return true;
    });
    const pending = library.switchAccount(
      target,
      "https://fixture.example",
      "fixture-admin",
      "fictional replacement password",
    );
    try {
      for (let i = 0; i < 30; i++) await Promise.resolve();
      expect(stop).toHaveBeenCalledOnce();
      if (target === "local") await library.disableLocal();
      else await library.disconnect();
    } finally {
      finish();
      await pending;
    }
    expect(loginLocal).not.toHaveBeenCalled();
    expect(loginAede).not.toHaveBeenCalled();
    expect(target === "local" ? library.localSession() : library.serverSession()).toBeUndefined();
    expect(library.accountChanging()).toBe(false);
  },
);

it("retires the old local account even when logout cleanup fails during a switch", async () => {
  const desktop = await import("../platform/desktop");
  const loginLocal = vi.spyOn(desktop, "loginLocalAccount");
  const library = mountLibrary();
  await library.enableLocal();
  vi.spyOn(library.player, "action").mockResolvedValue(true);
  vi.mocked(logoutAede).mockRejectedValueOnce(Error("Server logout cleanup failed"));
  await expect(
    library.switchAccount("local", "", "replacement", "fictional password"),
  ).rejects.toThrow("Server logout cleanup failed");
  expect(library.localSession()).toBeUndefined();
  expect(loginLocal).not.toHaveBeenCalled();
  expect(library.error()).toContain("Server logout cleanup failed");
  expect(library.accountChanging()).toBe(false);
});

it("admits a valid ASCII uppercase server login independently of the system locale", async () => {
  await withTurkishLoginLocale(async () => {
    const account = {
      nativeSession: "case-insensitive-login",
      server: "https://fixture.example",
      account: { id: "operator", username: "admin", role: "admin" },
    };
    vi.mocked(loginAede).mockResolvedValue(account);
    vi.mocked(syncAede).mockResolvedValue({
      server: account.server,
      accountId: account.account.id,
      scannedAt: 1,
      artists: [],
      albums: [],
    });
    const library = mountLibrary();
    vi.spyOn(library.player, "action").mockResolvedValue(true);
    await expect(
      library.switchAccount("server", account.server, "ADMIN", "fictional password"),
    ).resolves.toBeUndefined();
    expect(library.serverSession()?.account.username).toBe("admin");
    expect(library.error()).toBe("");
  });
});
