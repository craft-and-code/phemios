import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createNetworkAudio } from "./controller";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "../library/server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const request = vi.mocked(requestAede);
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "a", username: "a", role: "admin" },
};
let dispose: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  request.mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["network_audio_upnp"] }
      : path.endsWith("/discover")
        ? { items: [{ name: "Fixture renderer", endpoint: "http://192.168.1.20/device.xml" }] }
        : { id: 7, status: "running" },
  );
});
afterEach(() => {
  dispose?.();
  vi.clearAllTimers();
  vi.useRealTimers();
  request.mockReset();
});
function setup(tracks = ["track:one"], profile?: () => Promise<unknown>, policy?: () => string) {
  return createRoot((end) => {
    dispose = end;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    const beforeStart = vi.fn<(_current: () => boolean) => Promise<void>>(async () => {});
    const report = vi.fn();
    const audio = createNetworkAudio({
      source: () => "server",
      session: () => session(),
      queue: () => tracks.map((reference) => ({ reference })),
      beforeStart,
      ...(profile ? { profile } : {}),
      ...(policy ? { policy } : {}),
      report,
    });
    return { audio, setSession, beforeStart, report };
  });
}
it("performs no discovery until requested and binds commands to the exact session", async () => {
  const { audio, beforeStart } = setup();
  expect(request).not.toHaveBeenCalled();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  expect(beforeStart).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    { bind: "192.168.1.10", device: "http://192.168.1.20/device.xml", tracks: ["track:one"] },
    "server",
    owner,
  );
  expect(audio.active()).toBe(true);
});
it("clears devices and active status on logout and stops polling", async () => {
  const { audio, setSession } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  setSession(undefined);
  expect(audio.devices()).toEqual([]);
  expect(audio.run()).toBeUndefined();
  request.mockClear();
  await vi.advanceTimersByTimeAsync(5000);
  expect(request).not.toHaveBeenCalled();
});
it("ignores discovery responses from the former account", async () => {
  const { audio, setSession } = setup();
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.discover("192.168.1.10");
  setSession(undefined);
  resolve({ capabilities: ["network_audio_upnp"] });
  await pending;
  expect(request).toHaveBeenCalledTimes(1);
  expect(audio.devices()).toEqual([]);
});
it("requests Stop for a late accepted play after the presentation owner changes", async () => {
  const { audio, setSession } = setup();
  await audio.discover("192.168.1.10");
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await Promise.resolve();
  setSession({ ...owner, account: { ...owner.account, id: "b" } });
  resolve({ id: 7, status: "running" });
  await pending;
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/stop",
    {},
    "POST",
    { id: 7 },
    "server",
    owner,
  );
  expect(audio.run()).toBeUndefined();
});
it("waits for confirmed Stop and refuses foreign endpoints", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.99/device.xml");
  expect(audio.error()).not.toBe("");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  request.mockResolvedValueOnce({ id: 7, status: "stopping" });
  await audio.stop();
  expect(audio.active()).toBe(true);
  request.mockResolvedValueOnce({ id: 7, status: "stopped" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.active()).toBe(false);
});

it("cancels a pending discovery without publishing its late result", async () => {
  const { audio } = setup();
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.discover("192.168.1.10");
  audio.cancelRead();
  resolve({ capabilities: ["network_audio_upnp"] });
  await pending;
  expect(audio.busy()).toBe(false);
  expect(audio.devices()).toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
});
it("keeps unsupported servers explicit without starting discovery", async () => {
  const { audio } = setup();
  request.mockResolvedValueOnce({ capabilities: [] });
  await audio.discover("192.168.1.10");
  expect(audio.error()).toContain("Aède");
  expect(request).toHaveBeenCalledTimes(1);
});

it("clears a transient polling error after the receiver status is recovered", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  request.mockRejectedValueOnce(new Error("Temporary network read failure"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.error()).toContain("Temporary network read failure");
  request.mockResolvedValueOnce({ id: 7, status: "stopped" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.active()).toBe(false);
  expect(audio.error()).toBe("");
});

it("does not erase a refused Stop command when polling succeeds", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  request.mockRejectedValueOnce(new Error("Stop command refused"));
  await audio.stop();
  request.mockResolvedValueOnce({ id: 7, status: "running" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.error()).toContain("Stop command refused");
  expect(audio.active()).toBe(true);
});
it("ignores a pending old-owner status failure after logout", async () => {
  const { audio, setSession } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  let reject!: (error: Error) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  await vi.advanceTimersByTimeAsync(1000);
  setSession(undefined);
  reject(new Error("Former status failure"));
  for (let index = 0; index < 6; index++) await Promise.resolve();
  expect(audio.error()).toBe("");
  expect(audio.run()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
it("clears a recovered polling error when the server has no retained session", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  request.mockRejectedValueOnce(new Error("Transient failure"));
  await vi.advanceTimersByTimeAsync(1000);
  request.mockResolvedValueOnce(null);
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.run()).toBeUndefined();
  expect(audio.error()).toBe("");
});

it("ignores an already submitted discovery result after cancellation", async () => {
  const { audio } = setup();
  let resolve!: (value: unknown) => void;
  request.mockResolvedValueOnce({ capabilities: ["network_audio_upnp"] });
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.discover("192.168.1.10");
  await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(2);
  audio.cancelRead();
  resolve({ items: [{ name: "Retired renderer", endpoint: "http://192.168.1.20/device.xml" }] });
  await pending;
  expect(audio.devices()).toEqual([]);
  expect(audio.busy()).toBe(false);
  expect(audio.error()).toBe("");
});

it("does not submit playback after logout during local transport shutdown", async () => {
  const { audio, setSession, beforeStart } = setup();
  await audio.discover("192.168.1.10");
  let release!: () => void;
  beforeStart.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  request.mockClear();
  const pending = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  setSession(undefined);
  release();
  await pending;
  expect(request).not.toHaveBeenCalled();
  expect(audio.run()).toBeUndefined();
  expect(audio.busy()).toBe(false);
});

it("stops a late accepted play after cancellation without publishing it", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await Promise.resolve();
  audio.cancelRead();
  resolve({ id: 7, status: "running" });
  await pending;
  expect(request).toHaveBeenLastCalledWith(
    "/api/admin/v1/network-audio/stop",
    {},
    "POST",
    { id: 7 },
    "server",
    owner,
  );
  expect(audio.run()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it("refuses UPnP commands after the account loses administrator rights", async () => {
  const { audio, setSession, beforeStart } = setup();
  await audio.discover("192.168.1.10");
  setSession({ ...owner, account: { ...owner.account, role: "user" } });
  request.mockClear();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await audio.stop();
  expect(audio.enabled()).toBe(false);
  expect(audio.devices()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
  expect(beforeStart).not.toHaveBeenCalled();
});

it("stops a late accepted play after controller disposal", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await Promise.resolve();
  dispose();
  resolve({ id: 7, status: "running" });
  await pending;
  expect(request).toHaveBeenLastCalledWith(
    "/api/admin/v1/network-audio/stop",
    {},
    "POST",
    { id: 7 },
    "server",
    owner,
  );
  expect(vi.getTimerCount()).toBe(0);
});

async function discoverProfiles(audio: ReturnType<typeof createNetworkAudio>) {
  request.mockResolvedValueOnce({ capabilities: ["network_audio_upnp", "network_audio_profiles"] });
  request.mockResolvedValueOnce({
    items: [
      { name: "OpenHome", endpoint: "http://192.168.1.20/device.xml", protocol: "openhome" },
      { name: "Cast", endpoint: "192.168.1.21:8009", protocol: "googlecast" },
    ],
  });
  await audio.discover("192.168.1.10");
}
it("sends explicit OpenHome replacement only when requested", async () => {
  const { audio } = setup();
  await discoverProfiles(audio);
  await audio.start("192.168.1.10", "openhome:http://192.168.1.20/device.xml", { replace: true });
  expect(request).toHaveBeenLastCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    {
      bind: "192.168.1.10",
      device: "http://192.168.1.20/device.xml",
      protocol: "openhome",
      replace: true,
      tracks: ["track:one"],
    },
    "server",
    owner,
  );
});
it("Cast requires the current inspected fingerprint before stopping local audio", async () => {
  const { audio, beforeStart } = setup();
  await discoverProfiles(audio);
  const key = "googlecast:192.168.1.21:8009",
    pin = "a".repeat(64);
  await audio.start("192.168.1.10", key, { pin });
  expect(beforeStart).not.toHaveBeenCalled();
  request.mockResolvedValueOnce({ sha256: pin });
  await audio.inspect(key);
  await audio.start("192.168.1.10", key, { pin });
  expect(audio.runDevice()).toMatchObject({
    protocol: "googlecast",
    endpoint: "192.168.1.21:8009",
  });
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.runDevice()).toMatchObject({
    protocol: "googlecast",
    endpoint: "192.168.1.21:8009",
  });
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    {
      bind: "192.168.1.10",
      device: "192.168.1.21:8009",
      protocol: "googlecast",
      replace: false,
      certificate_sha256: pin,
      tracks: ["track:one"],
    },
    "server",
    owner,
  );
});
it("late Cast inspection cannot cross logout or cancellation", async () => {
  for (const logout of [true, false]) {
    const { audio, setSession } = setup();
    await discoverProfiles(audio);
    let finish!: (value: unknown) => void;
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = audio.inspect("googlecast:192.168.1.21:8009");
    if (logout) setSession(undefined);
    else audio.cancelRead();
    finish({ sha256: "a".repeat(64) });
    await pending;
    expect(audio.observed()).toBeUndefined();
    dispose();
  }
});
it("adds a literal SlimProto peer without requiring LAN discovery and refuses changed bind", async () => {
  const { audio, beforeStart } = setup();
  request.mockResolvedValueOnce({ capabilities: ["network_audio_profiles"] });
  await audio.addSlimproto("192.168.1.10", "192.168.1.22");
  await audio.start("192.168.1.99", "slimproto:192.168.1.22");
  expect(beforeStart).not.toHaveBeenCalled();
  await audio.start("192.168.1.10", "slimproto:192.168.1.22");
  expect(request).toHaveBeenLastCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    {
      bind: "192.168.1.10",
      device: "192.168.1.22",
      protocol: "slimproto",
      replace: false,
      tracks: ["track:one"],
    },
    "server",
    owner,
  );
});

it.each([
  ["openhome", "logout"],
  ["openhome", "cancel"],
  ["openhome", "dispose"],
  ["googlecast", "logout"],
  ["googlecast", "cancel"],
  ["googlecast", "dispose"],
  ["slimproto", "logout"],
  ["slimproto", "cancel"],
  ["slimproto", "dispose"],
] as const)(
  "retires late %s playback after %s with the original login",
  async (protocol, transition) => {
    const { audio, setSession } = setup();
    await discoverProfiles(audio);
    let key =
      protocol === "openhome"
        ? "openhome:http://192.168.1.20/device.xml"
        : "googlecast:192.168.1.21:8009";
    const settings: { pin?: string } = {};
    if (protocol === "googlecast") {
      settings.pin = "a".repeat(64);
      request.mockResolvedValueOnce({ sha256: settings.pin });
      await audio.inspect(key);
    }
    if (protocol === "slimproto") {
      request.mockResolvedValueOnce({ capabilities: ["network_audio_profiles"] });
      await audio.addSlimproto("192.168.1.10", "192.168.1.22");
      key = "slimproto:192.168.1.22";
    }
    let finish!: (value: unknown) => void;
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = audio.start("192.168.1.10", key, settings);
    await Promise.resolve();
    const submitted = request.mock.calls.at(-1)!;
    expect(submitted[0]).toBe("/api/admin/v1/network-audio/play");
    expect(submitted[3]).toMatchObject({ protocol });
    if (transition === "logout")
      setSession({ ...owner, account: { ...owner.account, id: "replacement" } });
    else if (transition === "cancel") audio.cancelRead();
    else dispose();
    finish({ id: 7, status: "running" });
    await pending;
    expect(request).toHaveBeenLastCalledWith(
      "/api/admin/v1/network-audio/stop",
      {},
      "POST",
      { id: 7 },
      "server",
      owner,
    );
    expect(audio.run()).toBeUndefined();
    expect(audio.error()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each(["discovery", "inspection"] as const)(
  "keeps the playback lease alive during a pending %s and retires it on logout",
  async (operation) => {
    const { audio, setSession } = setup();
    await discoverProfiles(audio);
    await audio.start("192.168.1.10", "openhome:http://192.168.1.20/device.xml");
    let finish!: (value: unknown) => void;
    request.mockClear();
    request.mockImplementation(async (path) => {
      if (
        path === `/api/admin/v1/network-audio/${operation === "discovery" ? "discover" : "inspect"}`
      )
        return new Promise((resolve) => {
          finish = resolve;
        });
      if (path === "/api/v1/status")
        return { capabilities: ["network_audio_upnp", "network_audio_profiles"] };
      return { id: 7, status: "running" };
    });
    const pending =
      operation === "discovery"
        ? audio.discover("192.168.1.10")
        : audio.inspect("googlecast:192.168.1.21:8009");
    await vi.advanceTimersByTimeAsync(6000);
    const heartbeats = request.mock.calls.filter(
      ([path, , method]) => path === "/api/admin/v1/network-audio" && method === "GET",
    );
    setSession(undefined);
    const retiredCount = request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(6000);
    finish(operation === "discovery" ? { items: [] } : { sha256: "a".repeat(64) });
    await pending;
    expect(heartbeats).toHaveLength(6);
    for (const heartbeat of heartbeats) expect(heartbeat.slice(4)).toEqual(["server", owner]);
    expect(request.mock.calls).toHaveLength(retiredCount);
    expect(audio.run()).toBeUndefined();
    expect(audio.observed()).toBeUndefined();
    expect(audio.devices()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each([{ capabilities: [] }, { capabilities: ["network_audio_upnp"] }])(
  "explains an unsupported engine before searching it for Cast receivers",
  async (info) => {
    const { audio } = setup();
    request.mockResolvedValueOnce(info);
    await audio.discover("192.168.1.10", true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(audio.error()).toContain("Chromecast");
    expect(audio.discoveredBind()).toBe("");
  },
);
it("keeps local playback when a network queue contains a live radio", async () => {
  const { audio, beforeStart } = setup(["track:one", "radio:live"]);
  await discoverProfiles(audio);
  await audio.start("192.168.1.10", "openhome:http://192.168.1.20/device.xml");
  expect(beforeStart).not.toHaveBeenCalled();
  expect(audio.active()).toBe(false);
  expect(audio.error()).toContain("64");
});

it("releases a replaced receiver session and stops polling without stopping the new owner", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  request.mockResolvedValueOnce({ id: 8, status: "running" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.active()).toBe(false);
  expect(audio.runDevice()).toBeUndefined();
  expect(audio.error()).toContain("changé");
  request.mockClear();
  await audio.stop();
  await vi.advanceTimersByTimeAsync(5000);
  expect(request).not.toHaveBeenCalled();
});

it("does not let an older in-flight poll resurrect a confirmed stop", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  let finishStop!: (value: unknown) => void, finishRead!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishStop = resolve;
      }),
  );
  const stopping = audio.stop();
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishRead = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(1000);
  finishStop({ id: 7, status: "stopped" });
  await stopping;
  finishRead({ id: 7, status: "running" });
  await vi.advanceTimersByTimeAsync(2000);
  expect(audio.run()?.status).toBe("stopped");
});

it("journals a receiver failure once even when the server reports HTTP success", async () => {
  const { audio, report } = setup();
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await vi.advanceTimersByTimeAsync(2000);
  request.mockResolvedValueOnce({
    id: 7,
    status: "failed",
    failure: "unreachable",
    detail: "private-address",
  });
  await vi.advanceTimersByTimeAsync(3000);
  expect(report.mock.calls).toEqual([
    ["upnp_receiver", "running"],
    ["upnp_receiver", "failed"],
    ["upnp_receiver", "unreachable"],
  ]);
  expect(JSON.stringify(audio.run())).not.toContain("private");
});

it("identifies partial discovery failures without journaling receiver text", async () => {
  const { audio, report } = setup();
  request
    .mockResolvedValueOnce({ capabilities: ["network_audio_profiles", "network_audio_upnp"] })
    .mockResolvedValueOnce({
      items: [],
      errors: ["Cast discovery failed", "UPnP/OpenHome discovery failed", "private-host"],
    });
  await audio.discover("192.168.1.10");
  expect(report.mock.calls).toEqual([
    ["googlecast_discovery", "error"],
    ["upnp_discovery", "error"],
  ]);
});

it("sends the captured DSP profile and refuses an engine without DSP support", async () => {
  const profile = vi.fn(async () => ({
    version: 1,
    normalize: "off",
    bass: 0,
    treble: 0,
    preamp: -6,
  }));
  const { audio, beforeStart } = setup(["track:one"], profile);
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  expect(beforeStart).not.toHaveBeenCalled();
  expect(audio.error()).toContain("DSP");
  request.mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? {
          capabilities: [
            "network_audio_upnp",
            "network_audio_profiles",
            "network_audio_dsp_f64_v1",
          ],
        }
      : path.endsWith("/discover")
        ? {
            items: [
              { name: "Fixture", endpoint: "http://192.168.1.20/device.xml", protocols: ["upnp"] },
            ],
          }
        : { id: 7, status: "running" },
  );
  await audio.discover("192.168.1.10");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  expect(profile).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    expect.objectContaining({
      processing: "dsp",
      dsp: { version: 1, normalize: "off", bass: 0, treble: 0, preamp: -6 },
    }),
    "server",
    owner,
  );
});
it("does not start the former account's receiver after a pending DSP profile resolves", async () => {
  let finish!: (value: unknown) => void;
  const pending = new Promise<unknown>((resolve) => {
    finish = resolve;
  });
  const profile = vi.fn(() => pending);
  const { audio, setSession, beforeStart } = setup(["track:one"], profile);
  request.mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? {
          capabilities: [
            "network_audio_upnp",
            "network_audio_profiles",
            "network_audio_dsp_f64_v1",
          ],
        }
      : {
          items: [
            { name: "Fixture", endpoint: "http://192.168.1.20/device.xml", protocols: ["upnp"] },
          ],
        },
  );
  await audio.discover("192.168.1.10");
  const starting = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await Promise.resolve();
  setSession({ ...owner, account: { ...owner.account, id: "other", username: "other" } });
  finish({ normalize: "off", bass: 0, treble: 0, preamp: 0 });
  await starting;
  expect(beforeStart).not.toHaveBeenCalled();
  expect(request.mock.calls.some(([path]) => path.endsWith("/play"))).toBe(false);
});

function dspEngine() {
  request.mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? {
          capabilities: [
            "network_audio_upnp",
            "network_audio_profiles",
            "network_audio_dsp_f64_v1",
          ],
        }
      : path.endsWith("/discover")
        ? {
            items: [
              { name: "Fixture", endpoint: "http://192.168.1.20/device.xml", protocols: ["upnp"] },
            ],
          }
        : { id: 7, status: "running" },
  );
}
it("chooses direct originals for Without DSP without preparing a profile", async () => {
  dspEngine();
  const profile = vi.fn(async () => ({
    version: 1,
    normalize: "off",
    bass: 0,
    treble: 0,
    preamp: -6,
  }));
  const [policy, setPolicy] = createSignal("without-effects");
  const { audio, setSession } = setup(["track:one"], profile, policy);
  await audio.discover("192.168.1.10");
  expect(audio.processing()).toBe("original");
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  expect(profile).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    expect.objectContaining({ processing: "original" }),
    "server",
    owner,
  );
  const body = request.mock.calls.find(([path]) => path.endsWith("/play"))?.[3] as Record<
    string,
    unknown
  >;
  expect(body).not.toHaveProperty("dsp");
  setPolicy("dsp");
  expect(audio.processing()).toBe("original");
  audio.setProcessing("dsp");
  expect(audio.processing()).toBe("original");
  setSession(undefined);
  setSession(owner);
  expect(audio.processing()).toBe("dsp");
});
it("admits DSP on a manually added SlimProto receiver before any discovery", async () => {
  dspEngine();
  const profile = vi.fn(async () => ({
    version: 1,
    normalize: "off",
    bass: 0,
    treble: 0,
    preamp: -6,
  }));
  const { audio } = setup(["track:one"], profile);
  await audio.addSlimproto("192.168.1.10", "192.168.1.20");
  await audio.start("192.168.1.10", "192.168.1.20");
  expect(audio.error()).toBe("");
  expect(request).toHaveBeenCalledWith(
    "/api/admin/v1/network-audio/play",
    {},
    "POST",
    expect.objectContaining({ processing: "dsp", protocol: "slimproto" }),
    "server",
    owner,
  );
});

it("supplies a live ownership guard while retiring local audio for network Play", async () => {
  const { audio, beforeStart, setSession } = setup();
  await audio.discover("192.168.1.10");
  let current: (() => boolean) | undefined, finish!: () => void;
  beforeStart.mockImplementationOnce(async (guard) => {
    current = guard;
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
  });
  const pending = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  try {
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(current).toBeTypeOf("function");
    expect(current!()).toBe(true);
    setSession(undefined);
    expect(current!()).toBe(false);
  } finally {
    finish();
    await pending;
  }
  expect(request.mock.calls.some(([path]) => path.endsWith("/play"))).toBe(false);
});

it("waits for a submitted Play before handing its confirmed run to Stop", async () => {
  const { audio } = setup();
  await audio.discover("192.168.1.10");
  let finish!: (value: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  const starting = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  let settled = false;
  const handoff = audio.pendingStart()!.then(() => {
    settled = true;
  });
  await Promise.resolve();
  expect(settled).toBe(false);
  finish({ id: 7, status: "running" });
  await handoff;
  expect(audio.busy()).toBe(false);
  expect(audio.run()).toEqual(expect.objectContaining({ id: 7, status: "running" }));
  request.mockResolvedValueOnce({ id: 7, status: "stopped" });
  await audio.stop();
  await starting;
  expect(audio.run()?.status).toBe("stopped");
});
it("cancels preparation before Play submission without waiting for metadata", async () => {
  const { audio, beforeStart } = setup();
  await audio.discover("192.168.1.10");
  let finish!: () => void;
  beforeStart.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  const starting = audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(audio.pendingStart()).toBeUndefined();
  audio.cancelRead();
  expect(audio.busy()).toBe(false);
  finish();
  await starting;
  expect(request.mock.calls.some(([path]) => path.endsWith("/play"))).toBe(false);
});

it("retires cached network telemetry on an unreadable lease and account change", async () => {
  const { audio, setSession } = setup();
  await audio.discover("192.168.1.10");
  request.mockResolvedValueOnce({ id: 7, status: "running", audio_chain: { id: "network/7/0" } });
  await audio.start("192.168.1.10", "http://192.168.1.20/device.xml");
  expect(audio.observation()?.audio_chain).toEqual({ id: "network/7/0" });
  request.mockRejectedValueOnce(Error("offline"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.observation()).toBeUndefined();
  setSession(undefined);
  expect(audio.observation()).toBeUndefined();
});
