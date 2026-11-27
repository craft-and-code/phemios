import { expect, it, vi } from "vitest";
import {
  accountSessionForSource,
  changeAccountForSession,
  changePasswordForSession,
} from "./account-password";
import type { AccountSession } from "./server";
const alice: AccountSession = {
  server: "https://music.example",
  nativeSession: "alice-first-login",
  account: { id: "alice", username: "alice", role: "admin" },
};
it.each(["logout", "replace", "same-account-relogin"])(
  "does not disconnect a successor after a password acknowledgement overtaken by %s",
  async (transition) => {
    let current: AccountSession | undefined = alice;
    let finish!: () => void;
    const change = vi.fn(async () => new Promise<void>((resolve) => (finish = resolve)));
    const disconnect = vi.fn(async () => {});
    const pending = changePasswordForSession({ session: () => current, change, disconnect });
    expect(change).toHaveBeenCalledWith(alice);
    // Native work may already have succeeded before its acknowledgement is handled by this view.
    finish();
    current =
      transition === "logout"
        ? undefined
        : {
            ...alice,
            nativeSession: "replacement-login",
            account: { ...alice.account, id: transition === "replace" ? "bob" : "alice" },
          };
    expect(await pending).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();
  },
);
it("disconnects the unchanged login after success, but never after refusal", async () => {
  const disconnect = vi.fn(async () => {});
  const change = vi.fn(async () => {});
  expect(await changePasswordForSession({ session: () => alice, change, disconnect })).toBe(true);
  expect(disconnect).toHaveBeenCalledOnce();
  change.mockRejectedValueOnce(new Error("Password refused"));
  await expect(
    changePasswordForSession({ session: () => alice, change, disconnect }),
  ).rejects.toThrow("Password refused");
  expect(disconnect).toHaveBeenCalledOnce();
});
it("does not submit a password change without a captured login", async () => {
  const change = vi.fn(),
    disconnect = vi.fn();
  expect(await changePasswordForSession({ session: () => undefined, change, disconnect })).toBe(
    false,
  );
  expect(change).not.toHaveBeenCalled();
  expect(disconnect).not.toHaveBeenCalled();
});

it("retains the active administrator when editing another account", async () => {
  const change = vi.fn(async () => {}),
    disconnect = vi.fn(async () => {});
  expect(
    await changeAccountForSession({
      targetOwner: "another-account",
      session: () => alice,
      change,
      disconnect,
    }),
  ).toBe(true);
  expect(change).toHaveBeenCalledExactlyOnceWith(alice);
  expect(disconnect).not.toHaveBeenCalled();
});

it.each(["logout", "replace", "same-account-relogin"] as const)(
  "does not retire a successor after a self-edit overtaken by %s",
  async (transition) => {
    let current: AccountSession | undefined = alice,
      finish!: () => void;
    const change = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const disconnect = vi.fn(async () => {});
    const pending = changeAccountForSession({
      targetOwner: alice.account.id,
      session: () => current,
      change,
      disconnect,
    });
    current =
      transition === "logout"
        ? undefined
        : {
            ...alice,
            nativeSession: "successor-login",
            account: { ...alice.account, id: transition === "replace" ? "bob" : alice.account.id },
          };
    finish();
    expect(await pending).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();
  },
);

it("preserves the active login when an administrative edit is refused", async () => {
  const disconnect = vi.fn(async () => {});
  await expect(
    changeAccountForSession({
      targetOwner: alice.account.id,
      session: () => alice,
      change: async () => {
        throw Error("Last administrator cannot be disabled");
      },
      disconnect,
    }),
  ).rejects.toThrow("Last administrator");
  expect(disconnect).not.toHaveBeenCalled();
});

it.each(["local", "server"] as const)(
  "retires the affected %s login after switching to the other source during a password change",
  async (source) => {
    const other = source === "local" ? "server" : "local";
    let selected = source;
    const sessions: Record<"local" | "server", AccountSession | undefined> = {
      local: { ...alice, nativeSession: "local-login" },
      server: {
        ...alice,
        nativeSession: "server-login",
        account: { ...alice.account, id: "remote-alice" },
      },
    };
    const retained = sessions[other];
    const library = {
      source: () => selected,
      session: () => sessions[selected],
      localSession: () => sessions.local,
      serverSession: () => sessions.server,
      disableLocal: vi.fn(async () => {
        sessions.local = undefined;
      }),
      disconnect: vi.fn(async () => {
        sessions.server = undefined;
      }),
    };
    const changed = vi.fn(async () => {
      selected = other;
    });
    expect(
      await changePasswordForSession({
        ...accountSessionForSource(library, source),
        change: changed,
      }),
    ).toBe(true);
    expect(sessions[source]).toBeUndefined();
    expect(sessions[other]).toBe(retained);
    expect(selected).toBe(other);
    expect(source === "local" ? library.disableLocal : library.disconnect).toHaveBeenCalledOnce();
    expect(source === "local" ? library.disconnect : library.disableLocal).not.toHaveBeenCalled();
  },
);
