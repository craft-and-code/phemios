import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createWindowPlacement } from "./window-placement";
import { parseWindowPlacement } from "./window-placement-model";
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
  interfacePreferences: { getItem: () => null, setItem: vi.fn() },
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
