import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createWindowPlacement } from "./window-placement";
import { parseWindowPlacement } from "./window-placement-model";
import { interfacePreferences } from "./account-preferences";
import { readWindowPlacement, applyWindowPlacement, getRuntimeInfo } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  getRuntimeInfo: vi.fn(),
  readWindowPlacement: vi.fn(),
  applyWindowPlacement: vi.fn(),
}));
vi.mock("./account-preferences", () => ({
  interfaceProfileIdentity: () => identity,
  interfaceProfileOwner: () => "fixture",
  interfacePreferences: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("./saved-settings", () => ({ announceSetting: vi.fn() }));
let identity = {};
let dispose = () => {};
const placement = {
  version: 1 as const,
  x: 100,
  y: 120,
  width: 1280,
  height: 860,
  maximized: false,
};
beforeEach(() => {
  identity = {};
  vi.mocked(interfacePreferences.getItem).mockReturnValue(null);
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: ["native_window_placement"],
  });
  vi.mocked(readWindowPlacement).mockResolvedValue(placement);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
});
afterEach(() => {
  dispose();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it("keeps malformed placement out of the native bridge and retains negative monitor coordinates", () => {
  expect(parseWindowPlacement({ ...placement, x: -1280 })).toMatchObject({ x: -1280 });
  for (const value of [
    { ...placement, width: NaN },
    { ...placement, x: Infinity },
    { ...placement, height: 2 },
    { ...placement, unexpected: true },
  ])
    expect(() => parseWindowPlacement(value)).toThrow();
});
it("waits for account publication before permitting normal close", async () => {
  const [ready] = createSignal(true);
  let finish!: () => void,
    finished = false;
  const flush = vi.fn(
    () =>
      new Promise<void>((done) => {
        finish = done;
      }),
  );
  const controller = createRoot((cleanup) => {
    dispose = cleanup;
    return createWindowPlacement({ ready, flush, failure: vi.fn() });
  });
  const pending = controller.save().then(() => {
    finished = true;
  });
  for (let i = 0; i < 12; i++) await Promise.resolve();
  expect(flush).toHaveBeenCalledOnce();
  expect(finished).toBe(false);
  finish();
  await pending;
  expect(finished).toBe(true);
  expect(applyWindowPlacement).not.toHaveBeenCalled();
});

it("keeps a failed account placement pending and republishes it after restart instead of restoring stale server geometry", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, raw: string) => values.set(key, raw),
    removeItem: (key: string) => values.delete(key),
  });
  const first = createRoot((cleanup) => {
    dispose = cleanup;
    return createWindowPlacement({
      ready: () => true,
      flush: async () => {
        throw Error("Offline");
      },
      failure: vi.fn(),
    });
  });
  await expect(first.save()).rejects.toThrow("Offline");
  expect(values.has("phemios.window.v1.pending:fixture")).toBe(true);
  dispose();
  const flush = vi.fn().mockResolvedValue(undefined);
  createRoot((cleanup) => {
    dispose = cleanup;
    return createWindowPlacement({ ready: () => true, flush, failure: vi.fn() });
  });
  for (let i = 0; i < 24; i++) await Promise.resolve();
  expect(applyWindowPlacement).toHaveBeenCalledWith(placement);
  expect(flush).toHaveBeenCalledOnce();
  expect(values.has("phemios.window.v1.pending:fixture")).toBe(false);
});

const settle = async () => {
  for (let i = 0; i < 32; i++) await Promise.resolve();
};

it("preserves fullscreen dimensions when the local engine reconnects to its profile", async () => {
  const [ready, setReady] = createSignal(true);
  let fullscreen = false;
  const size = { width: placement.width, height: placement.height };
  vi.mocked(interfacePreferences.getItem).mockReturnValue(JSON.stringify(placement));
  vi.mocked(readWindowPlacement).mockImplementation(async () => (fullscreen ? null : placement));
  vi.mocked(applyWindowPlacement).mockImplementation(async (value) => {
    size.width = value.width;
    size.height = value.height;
  });
  createRoot((cleanup) => {
    dispose = cleanup;
    createWindowPlacement({ ready, flush: async () => {}, failure: vi.fn() });
  });
  await settle();
  expect(applyWindowPlacement).toHaveBeenCalledOnce();
  fullscreen = true;
  size.width = 2560;
  size.height = 1600;
  setReady(false);
  identity = {};
  setReady(true);
  await settle();
  expect(size).toEqual({ width: 2560, height: 1600 });
  expect(applyWindowPlacement).toHaveBeenCalledOnce();
});

it("keeps fullscreen dimensions while restoring both device and account placement at startup", async () => {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (key.endsWith(".boot") ? JSON.stringify(placement) : null),
    setItem: vi.fn(),
  });
  vi.mocked(interfacePreferences.getItem).mockReturnValue(JSON.stringify(placement));
  vi.mocked(readWindowPlacement).mockResolvedValue(null);
  createRoot((cleanup) => {
    dispose = cleanup;
    createWindowPlacement({ ready: () => true, flush: async () => {}, failure: vi.fn() });
  });
  await settle();
  expect(applyWindowPlacement).not.toHaveBeenCalled();
});

it("reports unavailable native window state without applying saved dimensions", async () => {
  const failure = vi.fn();
  vi.mocked(interfacePreferences.getItem).mockReturnValue(JSON.stringify(placement));
  vi.mocked(readWindowPlacement).mockRejectedValue(Error("Native state unavailable"));
  createRoot((cleanup) => {
    dispose = cleanup;
    createWindowPlacement({ ready: () => true, flush: async () => {}, failure });
  });
  await settle();
  expect(applyWindowPlacement).not.toHaveBeenCalled();
  expect(failure).toHaveBeenCalledWith("Native state unavailable");
});

it.each(["profile replacement", "disposal"] as const)(
  "retires a pending native window check after %s",
  async (retirement) => {
    const [ready, setReady] = createSignal(true);
    let finish!: (value: unknown) => void;
    vi.mocked(interfacePreferences.getItem).mockReturnValue(JSON.stringify(placement));
    vi.mocked(readWindowPlacement)
      .mockResolvedValue(placement)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    createRoot((cleanup) => {
      dispose = cleanup;
      createWindowPlacement({ ready, flush: async () => {}, failure: vi.fn() });
    });
    await settle();
    expect(applyWindowPlacement).not.toHaveBeenCalled();
    if (retirement === "disposal") dispose();
    else {
      setReady(false);
      identity = {};
      setReady(true);
      await settle();
    }
    finish(placement);
    await settle();
    expect(applyWindowPlacement).toHaveBeenCalledTimes(retirement === "disposal" ? 0 : 1);
  },
);
