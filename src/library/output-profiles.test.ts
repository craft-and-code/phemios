import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activateInterfaceProfile, interfaceProfileIdentity } from "./account-preferences";
import { createOutputProfiles } from "./output-profiles";
import { parseOutputProfiles, outputRoute } from "./output-profile-store";
const storage = new Map<string, string>();
let dispose = () => {};
beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  activateInterfaceProfile("output-fixture", (v) => v);
});
afterEach(() => {
  dispose();
  vi.unstubAllGlobals();
});
function fixture() {
  return createRoot((cleanup) => {
    dispose = cleanup;
    const [device, setDevice] = createSignal("coreaudio:one"),
      [revision, setRevision] = createSignal(0);
    let document = { normalize: "album", bass: 1 },
      mode: "dsp" | "without-effects" | "dop" | "bit-perfect" = "dsp",
      nativeRevision = 0;
    const profiles = new Map([
      ["headphone", { normalize: "album", bass: 5 }],
      ["neutral", { normalize: "off", bass: 0 }],
    ]);
    const names = new Map([
      ["headphone", "Casque"],
      ["neutral", "Neutre"],
    ]);
    const call = vi.fn(async (raw: string) => {
      const request = JSON.parse(raw);
      let id = request.id;
      if (["save", "replace"].includes(request.action)) {
        if (request.revision !== nativeRevision) throw Error("stale native library");
        if (request.action === "save") {
          if ([...names.values()].some((name) => name.toLowerCase() === request.name.toLowerCase()))
            throw Error("duplicate preset name");
          id = `saved-${profiles.size}`;
          names.set(id, request.name);
        }
        profiles.set(id, request.profile);
        nativeRevision++;
      }
      if (request.action === "profile" && !profiles.has(id)) throw Error("missing profile");
      return JSON.stringify({
        version: 1,
        revision: nativeRevision,
        presets: [...profiles.keys()].map((id) => ({ id, name: names.get(id), readonly: false })),
        ...(id ? { id } : {}),
        ...(request.action === "profile" ? { profile: profiles.get(id) } : {}),
      });
    });
    const apply = vi.fn(
      async (raw: string, next: typeof mode, destination: string, current: () => boolean) => {
        if (!current()) throw Error("retired");
        document = JSON.parse(raw);
        mode = next;
        setDevice(outputRoute(destination, next));
        setRevision((v) => v + 1);
      },
    );
    const model = createOutputProfiles({
      device,
      policy: () => mode,
      revision,
      context: () => String(revision()),
      enabled: () => true,
      call,
      read: async () => JSON.stringify(document),
      apply,
    });
    return { model, call, apply, profiles, device, setDevice, read: () => document, setRevision };
  });
}
it("preserves the original default before applying an associated correction, then restores it for another output", async () => {
  const h = fixture();
  await h.model.refresh();
  expect(await h.model.apply("headphone")).toBe(true);
  expect(h.read().bass).toBe(5);
  expect(await h.model.remember(true)).toBe(true);
  expect(await h.model.recall("coreaudio:two")).toBe(true);
  expect(h.read().bass).toBe(1);
  expect(await h.model.recall("coreaudio:one")).toBe(true);
  expect(h.read().bass).toBe(5);
  h.setRevision((v) => v + 1);
  expect(h.model.modified()).toBe(true);
  await h.model.save("Casque personnalisé");
  expect(h.model.modified()).toBe(false);
});
it("does not borrow an old account's pending native profile or associations", async () => {
  const h = fixture();
  await h.model.apply("headphone");
  await h.model.remember(true);
  h.apply.mockClear();
  const original = h.call.getMockImplementation()!;
  let finish!: (s: string) => void;
  h.call.mockImplementation((raw) =>
    JSON.parse(raw).action === "profile"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : original(raw),
  );
  const pending = h.model.recall("coreaudio:one");
  await Promise.resolve();
  await Promise.resolve();
  activateInterfaceProfile("replacement-owner", (v) => v);
  h.model.reload();
  finish(JSON.stringify({ version: 1, revision: 1, presets: [], profile: { bass: 9 } }));
  expect(await pending).toBe(false);
  expect(h.apply).not.toHaveBeenCalled();
  expect(h.model.selected()).toBe("");
});
it("retains unreadable associations and refuses writes instead of destroying their bytes", async () => {
  const owner = interfaceProfileIdentity().owner ?? "device",
    key = "phemios.output-profiles.v1:" + encodeURIComponent(owner);
  const raw = '{"version":1,"bindings":[],"unexpected":true}';
  storage.set(key, raw);
  const h = fixture();
  expect(h.model.error()).toContain("invalides");
  expect(await h.model.save("New")).toBe(false);
  expect(h.call).not.toHaveBeenCalled();
  expect(storage.get(key)).toBe(raw);
});
it("refuses a deleted associated preset without applying a different correction", async () => {
  const h = fixture();
  await h.model.apply("headphone");
  await h.model.remember(true);
  h.profiles.delete("headphone");
  h.apply.mockClear();
  expect(await h.model.recall("coreaudio:one")).toBe(false);
  expect(h.apply).not.toHaveBeenCalled();
  expect(h.model.error()).toContain("missing");
});
it("rejects duplicated devices, unexpected volume data and inconsistent saved policies", () => {
  const b = { device: "coreaudio:one", id: "headphone", policy: "dsp" };
  for (const value of [
    { version: 1, bindings: [b, b] },
    { version: 1, bindings: [{ ...b, volume: 1 }] },
    { version: 1, bindings: [{ ...b, policy: "unknown" }] },
  ])
    expect(() => parseOutputProfiles(JSON.stringify(value))).toThrow();
  expect(outputRoute("@integer/coreaudio:one", "dop")).toBe("@dop/coreaudio:one");
});

it("preserves another account's default preset when creating a second account's fallback", async () => {
  const h = fixture();
  expect(await h.model.apply("headphone")).toBe(true);
  const first = [...h.profiles.entries()].map(([id, value]) => [id, JSON.stringify(value)]);
  activateInterfaceProfile("second-profile-owner", (v) => v);
  h.model.reload();
  expect(await h.model.apply("neutral")).toBe(true);
  expect(h.read().bass).toBe(0);
  for (const [id, text] of first) expect(JSON.stringify(h.profiles.get(id!))).toBe(text);
  expect(h.profiles.size).toBe(4);
});

it("distinguishes a slow profile inventory read from a playback-changing operation", async () => {
  const h = fixture();
  let release!: (value: string) => void;
  h.call.mockImplementationOnce(
    () =>
      new Promise<string>((yes) => {
        release = yes;
      }),
  );
  const pending = h.model.refresh();
  try {
    expect(h.model.busy()).toBe(true);
    expect(h.model.mutating()).toBe(false);
  } finally {
    release(JSON.stringify({ version: 1, revision: 0, presets: [] }));
    await pending;
  }
});
it("keeps the mode guard while a profile is actually being applied and releases it afterward", async () => {
  const h = fixture();
  let release!: () => void;
  h.apply.mockImplementationOnce(
    () =>
      new Promise<void>((yes) => {
        release = yes;
      }),
  );
  const applying = h.model.apply("headphone");
  expect(h.model.busy()).toBe(true);
  expect(h.model.mutating()).toBe(true);
  for (let i = 0; i < 30 && !release; i++) await Promise.resolve();
  expect(release).toBeTypeOf("function");
  release();
  await applying;
  expect(h.model.busy()).toBe(false);
  expect(h.model.mutating()).toBe(false);
});
it("clears the mode guard after a refused profile operation", async () => {
  const h = fixture();
  h.call.mockRejectedValueOnce(Error("profile refused"));
  await h.model.apply("headphone");
  expect(h.model.busy()).toBe(false);
  expect(h.model.mutating()).toBe(false);
});
