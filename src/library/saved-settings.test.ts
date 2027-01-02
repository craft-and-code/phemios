import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { announceSetting, createSavedSettings, parseAccountSettings } from "./saved-settings";
import { createFreshStatus } from "./fresh-status";
import { accountNameKey } from "./account-preference-keys";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import {
  interfacePreferences,
  accountPreferenceOwner,
  createAccountPreferenceProfiles,
} from "./account-preferences";
import {
  defaultToolPreferences,
  saveToolPreferences,
  readToolPreferences,
} from "./tool-preferences";
import { createHomeProfile } from "../home/profile";
import { defaultHomeSettings } from "../home/settings";
import { readPreferences, defaultPreferences } from "./preferences";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
let values: Map<string, string>;
beforeEach(() => {
  vi.resetAllMocks();
  values = new Map();
  vi.stubGlobal("window", Object.assign(new EventTarget(), { navigator: { language: "fr-FR" } }));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("document", { documentElement: { style: { setProperty: vi.fn() }, lang: "fr" } });
});
afterEach(() => vi.unstubAllGlobals());
const account = (id: string): AccountSession => ({
  server: "http://127.0.0.1:3412",
  nativeSession: `session-${id}`,
  account: { id, username: id, role: "user" },
});
const settle = async () => {
  for (let index = 0; index < 12; index++) await Promise.resolve();
};
it("announces the first device save in a reopened view even when its wording repeats", () => {
  const { settings, dispose } = createRoot((dispose) => ({
    settings: createSavedSettings(
      () => undefined,
      () => "local",
    ),
    dispose,
  }));
  try {
    announceSetting("phemios.duration", "true");
    const previousMessage = settings.status();
    expect(previousMessage).toBe("Préférences enregistrées sur cet appareil.");
    const fresh = createFreshStatus(settings.status);
    expect(fresh()).toBe("");
    announceSetting("phemios.duration", "false");
    expect(fresh()).toBe(previousMessage);
  } finally {
    dispose();
  }
});

it("refuses malformed account settings and excludes credentials from the projection", () => {
  expect(
    parseAccountSettings({ values: { "phemios.duration": true, password: "excluded" } }),
  ).toEqual({ "phemios.duration": true });
  expect(() => parseAccountSettings({ values: { "phemios.duration": "remaining" } })).toThrow();
  expect(() => parseAccountSettings({ values: { "phemios.visualizer": "unknown" } })).toThrow();
  for (const invalid of [42, "É".repeat(81), "Deux\nlignes"])
    expect(() => parseAccountSettings({ values: { [accountNameKey]: invalid } })).toThrow();
});
it("persists a local display name without changing the principal, restores it and can reset it", async () => {
  const owner = account("phemios-local");
  const stored: Record<string, unknown> = {};
  const [source, setSource] = createSignal<SourceId>("local");
  let refuse = false;
  vi.mocked(requestAede).mockImplementation(
    async (path, _query, method, body, origin, identity) => {
      if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
      if (method === "PATCH") {
        expect(origin).toBe("local");
        expect(identity).toBe(owner);
        if (refuse) throw Error("Write refused");
        Object.assign(stored, (body as { values: Record<string, unknown> }).values);
      }
      return { values: { ...stored } };
    },
  );
  const mount = () =>
    createRoot((dispose) => ({
      settings: createSavedSettings(() => owner, source),
      dispose,
    }));
  let { settings, dispose } = mount();
  try {
    await settle();
    expect(settings.accountName()).toBe("Compte local");
    refuse = true;
    await expect(settings.saveAccountName(owner, "Alice")).rejects.toThrow("Write refused");
    expect(settings.accountName()).toBe("Compte local");
    refuse = false;
    await settings.saveAccountName(owner, "  Élodie  ");
    expect(settings.accountName()).toBe("Élodie");
    expect(owner.account.username).toBe("phemios-local");
    expect(stored).toEqual({ [accountNameKey]: "Élodie" });
    setSource("server");
    expect(settings.accountName()).toBe("phemios-local");
    await expect(settings.saveAccountName(owner, "Camille")).rejects.toThrow();
    dispose();
    values.clear();
    setSource("local");
    ({ settings, dispose } = mount());
    await settle();
    expect(settings.accountName()).toBe("Élodie");
    await settings.saveAccountName(owner, " ");
    expect(settings.accountName()).toBe("Compte local");
    expect(stored).toEqual({ [accountNameKey]: "" });
  } finally {
    dispose();
  }
});
it("never publishes a pending display name into a replacement local account", async () => {
  const owner = account("phemios-local");
  const replacement = { ...owner, account: { ...owner.account, id: "replacement" } };
  const [session, setSession] = createSignal(owner);
  let complete!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: {} };
    return new Promise((resolve) => {
      complete = resolve;
    });
  });
  const { settings, dispose } = createRoot((dispose) => ({
    settings: createSavedSettings(session, () => "local"),
    dispose,
  }));
  try {
    await settle();
    const pending = settings.saveAccountName(owner, "Élodie");
    const rejected = expect(pending).rejects.toThrow();
    await settle();
    setSession(replacement);
    await settle();
    complete({ values: { [accountNameKey]: "Élodie" } });
    await rejected;
    expect(settings.accountName()).toBe("Compte local");
    expect(interfacePreferences.getItem(accountNameKey)).toBeNull();
  } finally {
    dispose();
  }
});
it("ignores a late response from a replaced account and preserves corrupt device stores", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["account_preferences"] }
      : new Promise((resolve) => {
          finish = resolve;
        }),
  );
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(account("one"));
  let settings!: ReturnType<typeof createSavedSettings>;
  createRoot((cleanup) => {
    dispose = cleanup;
    settings = createSavedSettings(session, () => "server");
  });
  await settle();
  const originalFinish = finish;
  setSession(undefined);
  originalFinish({ values: { "phemios.duration": true } });
  await settle();
  expect(values.size).toBe(0);
  values.set("phemios.appearance", "broken json");
  setSession(account("two"));
  await settle();
  finish({ values: { "phemios.duration": false } });
  await settle();
  expect(values.get("phemios.appearance")).toBe("broken json");
  expect(values.has("phemios.duration")).toBe(false);
  expect(settings.error()).toBe("");
  dispose();
});
it("serializes independent preference writes and never sends queued changes to a replacement account", async () => {
  let release!: () => void;
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: { "phemios.duration": false } };
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  let dispose!: () => void;
  const original = account("one"),
    [session, setSession] = createSignal<AccountSession | undefined>(original);
  createRoot((cleanup) => {
    dispose = cleanup;
    createSavedSettings(session, () => "server");
  });
  await settle();
  expect(
    vi
      .mocked(requestAede)
      .mock.calls.slice(0, 2)
      .map((call) => call[5]),
  ).toEqual([original, original]);
  announceSetting("phemios.duration", "true");
  announceSetting("phemios.visualizer", '"waves"');
  await settle();
  const patches = () => vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
  expect(patches()).toHaveLength(1);
  expect(patches()[0]?.[3]).toEqual({ values: { "phemios.duration": true } });
  expect(patches()[0]?.[5]).toBe(original);
  setSession(account("two"));
  release();
  await settle();
  expect(patches()).toHaveLength(1);
  dispose();
});

it("retains disabled and floating scenes and terminal bars through owner preferences", () => {
  for (const scene of ["off", "floating", "dust", "cover", "dsp"])
    expect(
      parseAccountSettings({
        values: { "phemios.visualizer": scene, "phemios.spectrum-style": "terminal" },
      }),
    ).toEqual({ "phemios.visualizer": scene, "phemios.spectrum-style": "terminal" });
  expect(() => parseAccountSettings({ values: { "phemios.spectrum-style": "random" } })).toThrow();
});

it("rolls back every account preference when a device write fails during hydration", async () => {
  values.set("phemios.duration", "true");
  values.set("phemios.visualizer", '"floating"');
  values.set("private-data", "untouched");
  const owner = account("one");
  const scoped = createAccountPreferenceProfiles(localStorage);
  scoped.activate(accountPreferenceOwner(owner, "server"));
  scoped.storage.setItem("phemios.duration", "true");
  scoped.storage.setItem("phemios.visualizer", '"floating"');
  const previous = [...values];
  let fail = true;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (key.startsWith("phemios.interface-profile.v1:") && fail) {
        fail = false;
        throw new Error("No space");
      }
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
  });
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["account_preferences"] }
      : { values: { "phemios.duration": false, "phemios.visualizer": "waves" } },
  );
  let dispose!: () => void;
  let settings!: ReturnType<typeof createSavedSettings>;
  createRoot((cleanup) => {
    dispose = cleanup;
    settings = createSavedSettings(
      () => owner,
      () => "server",
    );
  });
  await settle();
  expect([...values]).toEqual(previous);
  expect(settings.error()).toContain("No space");
  dispose();
});
it("refuses to overwrite an unreadable audio preference store on login", async () => {
  values.set("phemios.audio.v1", "broken legacy json");
  const owner = account("one");
  const scoped = createAccountPreferenceProfiles(localStorage);
  scoped.activate(accountPreferenceOwner(owner, "server"));
  scoped.storage.setItem("phemios.audio.v1", '"broken json"');
  const original = [...values];
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["account_preferences"] }
      : {
          values: {
            "phemios.audio.v1": { crossfadeMs: 0, repeat: "off", policy: "without-effects" },
          },
        },
  );
  let dispose!: () => void;
  let settings!: ReturnType<typeof createSavedSettings>;
  createRoot((cleanup) => {
    dispose = cleanup;
    settings = createSavedSettings(
      () => owner,
      () => "server",
    );
  });
  await settle();
  expect([...values]).toEqual(original);
  expect(values.has("phemios.duration")).toBe(false);
  expect(settings.error()).not.toBe("");
  dispose();
});

it("preserves edits made during account loading and then synchronizes their final value", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "GET")
      return new Promise((resolve) => {
        finish = resolve;
      });
    return undefined;
  });
  const owner = account("one");
  let dispose!: () => void;
  let settings!: ReturnType<typeof createSavedSettings>;
  createRoot((cleanup) => {
    dispose = cleanup;
    settings = createSavedSettings(
      () => owner,
      () => "server",
    );
  });
  await settle();
  interfacePreferences.setItem("phemios.visualizer", '"waves"');
  announceSetting("phemios.visualizer", '"waves"');
  interfacePreferences.setItem("phemios.visualizer", '"floating"');
  announceSetting("phemios.visualizer", '"floating"');
  finish({ values: { "phemios.visualizer": "sphere", "phemios.duration": true } });
  await settle();
  expect(interfacePreferences.getItem("phemios.visualizer")).toBe('"floating"');
  expect(interfacePreferences.getItem("phemios.duration")).toBe("true");
  const patches = vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
  expect(patches).toHaveLength(1);
  expect(patches[0]?.[3]).toEqual({ values: { "phemios.visualizer": "floating" } });
  expect(settings.error()).toBe("");
  dispose();
});

it("does not expose Alice's interface profile to logout or Bob's partial preferences", async () => {
  const alice = { ...defaultPreferences, language: "en" as const, background: "#222222" };
  const [session, setSession] = createSignal<AccountSession | undefined>(account("alice"));
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["account_preferences"] }
      : {
          values:
            session()?.account.id === "alice"
              ? { "phemios.appearance": alice }
              : { "phemios.duration": true },
        },
  );
  let dispose!: () => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    createSavedSettings(session, () => "server");
  });
  try {
    await settle();
    expect(readPreferences(interfacePreferences).background).toBe("#222222");
    setSession(undefined);
    expect(readPreferences(interfacePreferences)).toEqual({
      ...defaultPreferences,
      language: "fr",
    });
    setSession(account("bob"));
    await settle();
    expect(readPreferences(interfacePreferences)).toEqual({
      ...defaultPreferences,
      language: "fr",
    });
    const bob = { ...readPreferences(interfacePreferences), language: "en" as const };
    interfacePreferences.setItem("phemios.appearance", JSON.stringify(bob));
    announceSetting("phemios.appearance", JSON.stringify(bob));
    await settle();
    const patches = vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
    expect(patches[0]?.[3]).toEqual({ values: { "phemios.appearance": bob } });
    expect(bob.background).toBe(defaultPreferences.background);
    setSession(account("alice"));
    await settle();
    expect(readPreferences(interfacePreferences)).toEqual(alice);
    expect(values.has("phemios.appearance")).toBe(false);
  } finally {
    dispose();
  }
});

it("synchronizes cover sizes and their mode to the captured Aède account", async () => {
  const session = account("cover-owner");
  const stored = {
    ...defaultToolPreferences,
    coverSizesLinked: false,
    coverSize: 180,
    coverSizes: { albums: 220 },
  };
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) =>
    path.endsWith("status")
      ? { capabilities: ["account_preferences"] }
      : method === "PATCH"
        ? {}
        : { values: { "phemios.tools.v1": stored } },
  );
  let dispose!: () => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    createSavedSettings(
      () => session,
      () => "server",
    );
  });
  await settle();
  expect(readToolPreferences(interfacePreferences)).toMatchObject({
    coverSize: 180,
    coverSizesLinked: false,
    coverSizes: { albums: 220 },
  });
  saveToolPreferences(interfacePreferences, { coverSizesLinked: true, coverSize: 200 });
  await settle();
  expect(requestAede).toHaveBeenCalledWith(
    "/api/me/v1/preferences",
    {},
    "PATCH",
    { values: { "phemios.tools.v1": { ...stored, coverSizesLinked: true, coverSize: 200 } } },
    "server",
    session,
  );
  dispose();
});

it.each(["account", "relogin", "source"] as const)(
  "does not let an unresolved retired preference patch block the current %s scope",
  async (change) => {
    const original = account("one");
    const [session, setSession] = createSignal<AccountSession | undefined>(original);
    const [source, setSource] = createSignal<"server" | "local">("server");
    const completions: (() => void)[] = [];
    vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
      if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
      if (method === "GET") return { values: {} };
      return new Promise<void>((resolve) => completions.push(resolve));
    });
    let dispose!: () => void;
    const settings = createRoot((cleanup) => {
      dispose = cleanup;
      return createSavedSettings(session, source);
    });
    const patches = () => vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
    try {
      await settle();
      announceSetting("phemios.duration", "true");
      announceSetting("phemios.visualizer", '"waves"');
      await settle();
      expect(patches()).toHaveLength(1);
      if (change === "source") setSource("local");
      else
        setSession(
          change === "relogin" ? { ...original, nativeSession: "second-login" } : account("two"),
        );
      await settle();
      announceSetting("phemios.duration", "false");
      await settle();
      expect(patches()).toHaveLength(2);
      expect(patches()[1]?.[4]).toBe(source());
      expect(patches()[1]?.[5]).toBe(session());
      completions[0]?.();
      await settle();
      expect(patches()).toHaveLength(2);
      expect(settings.status()).toContain("Enregistrement");
      completions[1]?.();
      await settle();
      expect(settings.error()).toBe("");
      expect(settings.status()).toContain("Enregistré");
    } finally {
      dispose();
      completions.forEach((complete) => complete());
      await settle();
    }
  },
);

it("keeps patches for the active preference profile ordered", async () => {
  const completions: (() => void)[] = [];
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: {} };
    return new Promise<void>((resolve) => completions.push(resolve));
  });
  const original = account("one");
  let dispose!: () => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    createSavedSettings(
      () => original,
      () => "server",
    );
  });
  const patches = () => vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
  try {
    await settle();
    announceSetting("phemios.duration", "true");
    announceSetting("phemios.duration", "false");
    await settle();
    expect(patches()).toHaveLength(1);
    completions[0]?.();
    await settle();
    expect(patches()).toHaveLength(2);
    expect(patches().map((call) => call[3])).toEqual([
      { values: { "phemios.duration": true } },
      { values: { "phemios.duration": false } },
    ]);
    completions[1]?.();
    await settle();
  } finally {
    dispose();
    completions.forEach((complete) => complete());
    await settle();
  }
});

it("does not acknowledge all preferences when an unrelated save succeeds after a failed avatar write", async () => {
  const home = { ...defaultHomeSettings(), avatarUrl: "data:image/png;base64,AA==" };
  let refusePhoto = true;
  const stored: Record<string, unknown> = {};
  vi.mocked(requestAede).mockImplementation(async (path, _query, method, body) => {
    if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: stored };
    const patch = (body as { values: Record<string, unknown> }).values;
    if (refusePhoto && Object.hasOwn(patch, "phemios.home.v1")) throw Error("Photo write refused");
    Object.assign(stored, patch);
    return { values: stored };
  });
  let dispose!: () => void;
  const owner = account("photo-owner");
  const settings = createRoot((end) => {
    dispose = end;
    return createSavedSettings(
      () => owner,
      () => "server",
    );
  });
  try {
    await settle();
    interfacePreferences.setItem("phemios.home.v1", JSON.stringify(home));
    announceSetting("phemios.home.v1", JSON.stringify(home));
    await settle();
    expect(settings.error()).toContain("Photo write refused");
    announceSetting("phemios.duration", "true");
    await settle();
    expect(stored["phemios.duration"]).toBe(true);
    expect(stored["phemios.home.v1"]).toBeUndefined();
    expect(settings.error()).toContain("Photo write refused");
    expect(settings.status()).not.toContain("Enregistré dans");
    await expect(settings.flush()).rejects.toThrow("Photo write refused");
    refusePhoto = false;
    announceSetting("phemios.home.v1", JSON.stringify(home));
    await settings.flush();
    expect(stored["phemios.home.v1"]).toEqual(home);
    expect(settings.error()).toBe("");
    expect(settings.status()).toContain("Enregistré dans");
  } finally {
    dispose();
  }
});

it("publishes a prepared avatar to the account and restores it with an empty device cache", async () => {
  const avatar = "data:image/png;base64,AA==",
    owner = account("portrait-owner");
  const stored: Record<string, unknown> = {};
  vi.mocked(requestAede).mockImplementation(
    async (path, _query, method, body, source, identity) => {
      expect(source).toBe("server");
      expect(identity).toBe(owner);
      if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
      if (method === "PATCH")
        Object.assign(
          stored,
          structuredClone((body as { values: Record<string, unknown> }).values),
        );
      return { values: structuredClone(stored) };
    },
  );
  const mount = () =>
    createRoot((dispose) => {
      const settings = createSavedSettings(
        () => owner,
        () => "server",
      );
      const profile = createHomeProfile({
        identity: () => owner,
        read: () => interfacePreferences.getItem("phemios.home.v1"),
        write: (value) => {
          const raw = JSON.stringify(value);
          interfacePreferences.setItem("phemios.home.v1", raw);
          announceSetting("phemios.home.v1", raw);
        },
        encode: async () => avatar,
      });
      return { settings, profile, dispose };
    });
  const first = mount();
  try {
    await settle();
    first.profile.reload();
    await first.profile.avatar({} as File);
    await first.settings.flush();
    expect(stored["phemios.home.v1"]).toEqual({ ...defaultHomeSettings(), avatarUrl: avatar });
  } finally {
    first.dispose();
  }
  values.clear();
  const second = mount();
  try {
    await settle();
    second.profile.reload();
    expect(second.profile.value().avatarUrl).toBe(avatar);
    expect(second.settings.error()).toBe("");
    const patches = vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH");
    expect(patches).toHaveLength(1);
  } finally {
    second.dispose();
  }
});

it.each(["Les données ont changé ou sont occupées. Réessayez.", "Data changed or is busy. Retry."])(
  "retries an unchanged avatar preference only after a refused store conflict: %s",
  async (message) => {
    vi.useFakeTimers();
    let attempts = 0;
    const home = { ...defaultHomeSettings(), avatarUrl: "data:image/png;base64,AA==" };
    const stored: Record<string, unknown> = {};
    vi.mocked(requestAede).mockImplementation(async (path, _query, method, body) => {
      if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
      if (method === "GET") return { values: stored };
      if (++attempts <= 2) throw Error(message);
      Object.assign(stored, (body as { values: Record<string, unknown> }).values);
      return { values: stored };
    });
    let dispose!: () => void;
    const owner = account("busy-photo"),
      settings = createRoot((end) => {
        dispose = end;
        return createSavedSettings(
          () => owner,
          () => "server",
        );
      });
    try {
      await settle();
      interfacePreferences.setItem("phemios.home.v1", JSON.stringify(home));
      announceSetting("phemios.home.v1", JSON.stringify(home));
      await settle();
      expect(stored["phemios.home.v1"]).toBeUndefined();
      expect(settings.status()).toContain("Enregistrement");
      await vi.advanceTimersByTimeAsync(3000);
      await settings.flush();
      expect(attempts).toBe(3);
      expect(stored["phemios.home.v1"]).toEqual(home);
      expect(settings.error()).toBe("");
      expect(settings.status()).toContain("Enregistré dans");
    } finally {
      dispose();
      vi.useRealTimers();
    }
  },
);

it("bounds preference conflict retries and retains the local photo without a false account acknowledgement", async () => {
  vi.useFakeTimers();
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: {} };
    throw Error("Les données ont changé ou sont occupées. Réessayez.");
  });
  let dispose!: () => void;
  const owner = account("blocked-photo"),
    settings = createRoot((end) => {
      dispose = end;
      return createSavedSettings(
        () => owner,
        () => "server",
      );
    });
  const home = { ...defaultHomeSettings(), avatarUrl: "data:image/png;base64,AA==" };
  try {
    await settle();
    interfacePreferences.setItem("phemios.home.v1", JSON.stringify(home));
    announceSetting("phemios.home.v1", JSON.stringify(home));
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.mocked(requestAede).mock.calls.filter((row) => row[2] === "PATCH")).toHaveLength(5);
    expect(JSON.parse(interfacePreferences.getItem("phemios.home.v1")!).avatarUrl).toBe(
      home.avatarUrl,
    );
    await expect(settings.flush()).rejects.toThrow("occupées");
    expect(settings.status()).not.toContain("Enregistré dans");
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("retires a waiting preference retry when its owner is replaced", async () => {
  vi.useFakeTimers();
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: {} };
    throw Error("Les données ont changé ou sont occupées. Réessayez.");
  });
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(account("old"));
  const settings = createRoot((end) => {
    dispose = end;
    return createSavedSettings(session, () => "server");
  });
  try {
    await settle();
    announceSetting("phemios.duration", "true");
    await settle();
    expect(settings.status()).toContain("Enregistrement");
    setSession(account("new"));
    await vi.advanceTimersByTimeAsync(5000);
    await settings.flush();
    expect(vi.mocked(requestAede).mock.calls.filter((row) => row[2] === "PATCH")).toHaveLength(1);
    expect(settings.error()).toBe("");
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("keeps local colour changes responsive and sends only the latest queued palette", async () => {
  type Patch = Record<string, unknown>;
  const patches: Patch[] = [];
  let finish!: (reply: { values: Patch }) => void;
  vi.mocked(requestAede).mockImplementation(async (path, _query, method, body) => {
    if (path.endsWith("status")) return { capabilities: ["account_preferences"] };
    if (method === "GET") return { values: {} };
    const patch = (body as { values: Patch }).values;
    patches.push(patch);
    if (patches.length === 1)
      return new Promise((resolve) => {
        finish = resolve;
      });
    return { values: patch };
  });
  const owner = account("colours");
  const { settings, dispose } = createRoot((dispose) => ({
    settings: createSavedSettings(
      () => owner,
      () => "server",
    ),
    dispose,
  }));
  const palette = (red: number) => ({
    ...defaultPreferences,
    accent: `#${red.toString(16).padStart(2, "0")}a028`,
  });
  function select(red: number) {
    const raw = JSON.stringify(palette(red));
    interfacePreferences.setItem("phemios.appearance", raw);
    announceSetting("phemios.appearance", raw);
  }
  try {
    await settle();
    select(1);
    await settle();
    expect(patches).toEqual([{ "phemios.appearance": palette(1) }]);
    for (let red = 2; red <= 41; red++) select(red);
    expect(readPreferences(interfacePreferences)).toEqual(palette(41));
    expect(patches).toHaveLength(1);
    finish({ values: patches[0]! });
    await settings.flush();
    expect(patches).toEqual([
      { "phemios.appearance": palette(1) },
      { "phemios.appearance": palette(41) },
    ]);
  } finally {
    dispose();
  }
});

it("waits for the personalized account preferences before saving its shared display and login name", async () => {
  const owner = account("local");
  owner.account.username = "operator";
  let finish!: (value: unknown) => void;
  const patch = vi.fn();
  vi.mocked(requestAede).mockImplementation(async (path, _query, method, body) => {
    if (path === "/api/v1/status") return { capabilities: ["account_preferences"] };
    if (method === "PATCH") {
      patch(body);
      return { values: (body as { values: unknown }).values };
    }
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const state = createRoot((dispose) => ({
    settings: createSavedSettings(
      () => owner,
      () => "local",
    ),
    dispose,
  }));
  await settle();
  const save = state.settings.saveAccountName(owner, "Operator");
  expect(patch).not.toHaveBeenCalled();
  finish({ values: { [accountNameKey]: "Previous display name" } });
  await save;
  expect(patch).toHaveBeenCalledWith({ values: { [accountNameKey]: "Operator" } });
  expect(state.settings.accountName()).toBe("Operator");
  state.dispose();
});

it("reloads a restored preference snapshot without relogging or rewriting its old projection", async () => {
  const owner = account("alice");
  let duration = false;
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["account_preferences"] }
      : { values: { "phemios.duration": duration } },
  );
  let dispose!: () => void;
  const settings = createRoot((stop) => {
    dispose = stop;
    return createSavedSettings(
      () => owner,
      () => "local",
    );
  });
  await settle();
  expect(JSON.parse(interfacePreferences.getItem("phemios.duration")!)).toBe(false);
  duration = true;
  await settings.reload();
  expect(JSON.parse(interfacePreferences.getItem("phemios.duration")!)).toBe(true);
  expect(settings.ready()).toBe(true);
  expect(vi.mocked(requestAede).mock.calls.filter((call) => call[2] === "PATCH")).toHaveLength(0);
  dispose();
});
