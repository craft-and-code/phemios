import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createMissingCatalog, type MissingAlbum } from "./missing";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "listener", username: "listener", role: "user" },
};
function fixture(
  options: {
    failAt?: number;
    wait?: () => Promise<void>;
    batch?: boolean;
    count?: number;
    failRefresh?: boolean;
  } = {},
) {
  const count = options.count ?? 5;
  const rows: MissingAlbum[] = Array.from({ length: count }, (_, index) => {
    const group = `${String(index).padStart(8, "0")}-1234-1234-1234-123456789abc`;
    return {
      artist: "artist:one",
      artist_name: "One",
      release_group: group,
      title: `Suggestion ${index}`,
      year: 2000 + index,
      set_aside: index === count - 1,
      source: "musicbrainz",
      url: `https://musicbrainz.org/release-group/${group}`,
    };
  });
  let writes = 0;
  const request = vi
    .mocked(requestAede)
    .mockImplementation(async (path, query, method, body, source, account) => {
      expect(source).toBe("server");
      if (method === "PUT") {
        expect(account).toBe(owner);
        if (++writes === options.failAt) throw Error("Write refused");
        await options.wait?.();
        const value = body as {
          release_group?: string;
          release_groups?: string[];
          set_aside: boolean;
        };
        for (const group of value.release_groups ?? [value.release_group!])
          rows.find((row) => row.release_group === group)!.set_aside = value.set_aside;
        return;
      }
      if (path === "/api/v1/status")
        return {
          capabilities: [
            "missing_studio_albums",
            ...(options.batch ? ["missing_decision_batch_v1"] : []),
          ],
        };
      if (writes && options.failRefresh) throw Error("Refresh unavailable");
      return {
        items: rows
          .slice(Number(query?.offset ?? 0), Number(query?.offset ?? 0) + 200)
          .map((row) => ({ ...row, ...(account === owner ? {} : { set_aside: false }) })),
        total: rows.length,
        scanned_at: 1,
      };
    });
  const host = createRoot((dispose) => {
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    const missing = createMissingCatalog(
      () => undefined,
      session,
      () => 1,
    );
    return { missing, dispose, setSession };
  });
  const visible = () => host.missing.rows().filter((row) => !row.set_aside);
  return { ...host, visible, request };
}

it("hides the captured suggestions with one final refresh and retains individual restoration", async () => {
  const host = fixture();
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const captured = host.visible();
    await host.missing.decideMany(captured, true);
    expect(host.visible()).toHaveLength(0);
    expect(host.missing.rows()).toHaveLength(5);
    expect(
      host.request.mock.calls.filter((call) => call[2] === "PUT").map((call) => call[3]),
    ).toEqual(captured.map((row) => ({ release_group: row.release_group, set_aside: true })));
    expect(
      host.request.mock.calls.filter(
        (call) => call[0] === "/api/me/v1/missing" && call[2] === "GET",
      ),
    ).toHaveLength(2);
    await host.missing.decide(host.missing.rows()[0]!, false);
    expect(host.visible().map((row) => row.title)).toEqual(["Suggestion 0"]);
  } finally {
    host.dispose();
  }
});

it("publishes confirmed partial success and stops at the first refused write", async () => {
  const host = fixture({ failAt: 2 });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    await expect(host.missing.decideMany(host.visible(), true)).rejects.toThrow("Write refused");
    expect(host.visible()).toHaveLength(3);
    expect(host.missing.rows()[0]?.set_aside).toBe(true);
    expect(host.request.mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(2);
  } finally {
    host.dispose();
  }
});

it("retires the remaining captured writes when the account changes during the first acknowledgement", async () => {
  let finish!: () => void;
  const host = fixture({
    wait: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const pending = host.missing.decideMany(host.visible(), true);
    const refused = expect(pending).rejects.toThrow("Session invalide");
    await vi.waitFor(() => expect(finish).toBeDefined());
    host.setSession({ ...owner, account: { ...owner.account, id: "other" } });
    await vi.waitFor(() => expect(host.visible()).toHaveLength(5));
    finish();
    await refused;
    expect(host.request.mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(1);
    expect(host.visible()).toHaveLength(5);
  } finally {
    host.dispose();
  }
});

it("refuses a mixed-source batch before changing either account", async () => {
  const host = fixture();
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const first = host.visible()[0]!;
    await expect(
      host.missing.decideMany([first, { ...first, artist: "artist:@phemios/local/one" }], true),
    ).rejects.toThrow("Origines incompatibles");
    expect(host.request.mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(0);
  } finally {
    host.dispose();
  }
});

it("hides all captured rows immediately while a single batch acknowledgement is pending", async () => {
  let finish!: () => void;
  const host = fixture({
    batch: true,
    wait: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const rows = host.visible();
    const pending = host.missing.decideMany(rows, true);
    expect(host.visible()).toHaveLength(0);
    expect(host.request.mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(1);
    expect(host.request.mock.calls.find((call) => call[2] === "PUT")?.[3]).toEqual({
      release_groups: rows.map((row) => row.release_group),
      set_aside: true,
    });
    await host.missing.refetch();
    expect(host.visible()).toHaveLength(0);
    finish();
    await pending;
    expect(host.visible()).toHaveLength(0);
  } finally {
    host.dispose();
  }
});

it.each([false, true])(
  "restores refused rows and retains confirmed chunks even if refresh fails: %s",
  async (failRefresh) => {
    const host = fixture({ batch: true, count: 202, failAt: 2, failRefresh });
    try {
      await vi.waitFor(() => expect(host.visible()).toHaveLength(201));
      const pending = host.missing.decideMany(host.visible(), true);
      expect(host.visible()).toHaveLength(0);
      await expect(pending).rejects.toThrow("Write refused");
      expect(host.visible().map((row) => row.title)).toEqual(["Suggestion 200"]);
      const writes = host.request.mock.calls.filter((call) => call[2] === "PUT");
      expect(writes).toHaveLength(2);
      expect((writes[0]![3] as { release_groups: string[] }).release_groups).toHaveLength(200);
      expect((writes[1]![3] as { release_groups: string[] }).release_groups).toHaveLength(1);
    } finally {
      host.dispose();
    }
  },
);

it("rolls back a failed first write while legacy engines also hide immediately", async () => {
  let reject!: (failure: Error) => void;
  const host = fixture({
    wait: () =>
      new Promise<void>((_resolve, fail) => {
        reject = fail;
      }),
  });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const pending = host.missing.decideMany(host.visible(), true);
    const refused = expect(pending).rejects.toThrow("Network unavailable");
    expect(host.visible()).toHaveLength(0);
    reject(Error("Network unavailable"));
    await refused;
    expect(host.visible()).toHaveLength(4);
  } finally {
    host.dispose();
  }
});

it("rejects overlapping edits without overriding a pending decision", async () => {
  let finish!: () => void;
  const host = fixture({
    batch: true,
    wait: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const rows = host.visible();
    const pending = host.missing.decideMany(rows, true);
    await expect(host.missing.decide(rows[0]!, false)).rejects.toThrow("en cours");
    expect(host.request.mock.calls.filter((call) => call[2] === "PUT")).toHaveLength(1);
    expect(host.visible()).toHaveLength(0);
    finish();
    await pending;
  } finally {
    host.dispose();
  }
});

it("keeps an individual card mounted until acknowledgement so it can display a refusal", async () => {
  let reject!: (failure: Error) => void;
  const host = fixture({
    wait: () =>
      new Promise<void>((_resolve, fail) => {
        reject = fail;
      }),
  });
  try {
    await vi.waitFor(() => expect(host.visible()).toHaveLength(4));
    const row = host.visible()[0]!;
    const pending = host.missing.decide(row, true);
    expect(host.missing.pending(row)).toBe(true);
    expect(host.visible()).toHaveLength(4);
    const refused = expect(pending).rejects.toThrow("Write refused");
    reject(Error("Write refused"));
    await refused;
    expect(host.missing.pending(row)).toBe(false);
    expect(host.visible()).toHaveLength(4);
  } finally {
    host.dispose();
  }
});
