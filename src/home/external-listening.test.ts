import { createRoot } from "solid-js";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createExternalListening } from "./external-listening";
import type { ExternalListeningInput } from "./external-listening-queue";
import type { ExternalOwner, ExternalReport } from "./external-listening-model";
import type { AccountSession } from "../library/server";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const station = { uuid: "11111111-1111-4111-8111-111111111111", name: "Example Radio" };
const feed = { url: "https://feeds.example.test/show.xml", title: "Example Podcast" };
let monotonic = 0;
const owner = (id = "alice"): AccountSession => ({
  nativeSession: id,
  server: "https://library.example.test",
  account: { id, username: id, role: "user" },
});
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  vi.setSystemTime(new Date("2026-11-03T10:00:00Z"));
  monotonic = 0;
  vi.spyOn(performance, "now").mockImplementation(() => monotonic);
  vi.mocked(requestAede).mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
function step(ms: number) {
  monotonic += ms;
  vi.setSystemTime(Date.now() + ms);
}
function fixture(overrides: Partial<ExternalListeningInput> = {}, production = false) {
  let account: AccountSession | undefined = owner(),
    sequence = 0;
  const post = vi.fn(async (_scope: ExternalOwner, _body: ExternalReport) => ({
    accepted: true,
    client_declared: true,
  }));
  const supported = vi.fn(async () => true),
    report = vi.fn();
  return createRoot((dispose) => {
    const listening = createExternalListening({
      capture: () => (account ? { source: "server", owner: account } : undefined),
      session: () => account,
      ...(production ? {} : { post, supported }),
      report,
      programmesSupported: async () => true,
      randomId: () => "00000000-0000-4000-8000-" + String(++sequence).padStart(12, "0"),
      ...overrides,
    });
    return {
      listening,
      dispose,
      post,
      supported,
      report,
      replace(value?: AccountSession) {
        account = value;
      },
    };
  });
}
it("counts playing intervals only, retaining an event through pause and stalls", async () => {
  const f = fixture(),
    initial = Date.now() / 1000;
  f.listening.beginRadio(station);
  step(12_000);
  f.listening.observe("radio", "playing");
  step(4_000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls[0]?.[1]).toMatchObject({
    duration_ms: 4000,
    started_at: initial + 12,
    key: station.uuid,
  });
  const id = f.post.mock.calls[0]?.[1].event_id;
  step(20_000);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(3000);
  f.listening.observe("radio", "connecting");
  await f.listening.flush();
  expect(f.post.mock.calls[1]?.[1]).toMatchObject({ event_id: id, duration_ms: 7000 });
  step(9000);
  await f.listening.flush();
  expect(f.post).toHaveBeenCalledTimes(2);
  f.dispose();
});
it("records a live station promptly without counting its connection time", async () => {
  const f = fixture();
  try {
    f.listening.beginRadio(station);
    monotonic += 4_000;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(f.post).not.toHaveBeenCalled();
    const started = Date.now() / 1000;
    f.listening.observe("radio", "playing");
    monotonic += 1_000;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(f.post).toHaveBeenCalledOnce();
    expect(f.post.mock.calls[0]?.[1]).toMatchObject({
      key: station.uuid,
      started_at: started,
      duration_ms: 1000,
    });
  } finally {
    f.dispose();
  }
});
it("batches continuous playback every thirty seconds without repeating an unchanged cumulative report", async () => {
  const f = fixture();
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  monotonic += 30_000;
  await vi.advanceTimersByTimeAsync(30_000);
  await f.listening.flush();
  expect(f.post).toHaveBeenCalledTimes(1);
  expect(f.post.mock.calls[0]?.[1].duration_ms).toBe(30_000);
  await f.listening.flush();
  expect(f.post).toHaveBeenCalledTimes(1);
  f.dispose();
});
it("retries an uncertain acknowledgement with the same ID and cumulative time", async () => {
  const f = fixture();
  f.post.mockRejectedValueOnce(Error("temporary write failure"));
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(5000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.listening.error()).toBe("temporary write failure");
  expect(f.listening.pending()).toBe(1);
  const first = f.post.mock.calls[0]?.[1];
  await f.listening.retry();
  expect(f.post.mock.calls[1]?.[1]).toEqual(first);
  expect(f.listening.error()).toBe("");
  expect(f.listening.pending()).toBe(0);
  await f.listening.retry();
  expect(f.post).toHaveBeenCalledTimes(2);
  f.dispose();
});
it("coalesces a final pause behind an in-flight acknowledgement without concurrent posts", async () => {
  const f = fixture();
  let finish!: (value: { accepted: boolean; client_declared: boolean }) => void;
  f.post.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await vi.advanceTimersByTimeAsync(0);
  expect(f.post).toHaveBeenCalledTimes(1);
  f.listening.observe("radio", "playing");
  step(2000);
  f.listening.observe("radio", "paused");
  expect(f.post).toHaveBeenCalledTimes(1);
  finish({ accepted: true, client_declared: true });
  await f.listening.flush();
  expect(f.post.mock.calls.map((row) => row[1].duration_ms)).toEqual([1000, 3000]);
  expect(f.post.mock.calls[1]?.[1].event_id).toBe(f.post.mock.calls[0]?.[1].event_id);
  f.dispose();
});
it("groups episodes by a hashed feed while each episode retains a distinct event", async () => {
  const f = fixture();
  for (const id of ["episode-one", "episode-two"]) {
    f.listening.beginPodcast(feed, { id, title: id });
    f.listening.observe("podcast", "playing");
    step(2000);
    f.listening.observe("podcast", "ended");
    await f.listening.flush();
  }
  const rows = f.post.mock.calls.map((row) => row[1]);
  expect(rows).toHaveLength(2);
  expect(rows[0]?.event_id).not.toBe(rows[1]?.event_id);
  expect(rows.map((row) => row.key)).toEqual(
    Array(2).fill(createHash("sha256").update(feed.url).digest("hex")),
  );
  expect(JSON.stringify(rows)).not.toContain(feed.url);
  expect(rows.map((row) => row.duration_ms)).toEqual([2000, 2000]);
  expect(rows.map((row) => row.broadcasts)).toEqual([["episode-one"], ["episode-two"]]);
  f.dispose();
});
it("does not transfer an old owner's active clock or pending retry to another login", async () => {
  const f = fixture();
  f.post.mockRejectedValueOnce(Error("old write failed"));
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  const oldId = f.post.mock.calls[0]?.[1].event_id;
  const next = owner("bob");
  f.replace(next);
  f.listening.retire();
  expect(f.listening.error()).toBe("");
  await f.listening.retry();
  expect(f.post).toHaveBeenCalledTimes(1);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(2000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls[1]?.[0].owner).toBe(next);
  expect(f.post.mock.calls[1]?.[1]).toMatchObject({ duration_ms: 2000 });
  expect(f.post.mock.calls[1]?.[1].event_id).not.toBe(oldId);
  f.dispose();
});
it("retires a late capability reply instead of submitting former-owner evidence", async () => {
  let finish!: (value: boolean) => void;
  const f = fixture({
    supported: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  f.replace(owner("bob"));
  f.listening.retire();
  finish(true);
  await f.listening.flush();
  expect(f.post).not.toHaveBeenCalled();
  expect(f.report).not.toHaveBeenCalled();
  f.dispose();
});
it("keeps old engines and anonymous/read-only listening free of new mutation requests", async () => {
  const f = fixture({ supported: async () => false });
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post).not.toHaveBeenCalled();
  expect(f.report).not.toHaveBeenCalled();
  f.replace(undefined);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post).not.toHaveBeenCalled();
  f.replace({ ...owner(), account: { ...owner().account, role: "auditor" } });
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post).not.toHaveBeenCalled();
  f.dispose();
});
it("uses shared capability discovery and captured bridge admission for the production POST", async () => {
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["external_listening_v1"] }
      : { accepted: true, client_declared: true },
  );
  const f = fixture({}, true);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(requestAede).toHaveBeenCalledWith(
    "/api/me/v1/external-listening",
    {},
    "POST",
    expect.objectContaining({ kind: "radio", key: station.uuid, duration_ms: 1000 }),
    "server",
    expect.objectContaining({ nativeSession: "alice" }),
  );
  f.dispose();
});
it("suspends the clock across page freeze and resumes only its captured playback", async () => {
  const f = fixture();
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(2000);
  f.listening.suspend();
  await f.listening.flush();
  step(3_600_000);
  f.listening.resume();
  step(3000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls.map((row) => row[1].duration_ms)).toEqual([2000, 5000]);
  f.dispose();
});
it("rotates long sessions before the server retry horizon while preserving all measured time", async () => {
  const f = fixture();
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(23 * 3_600_000);
  await f.listening.flush();
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls.map((row) => row[1].duration_ms)).toEqual([23 * 3_600_000, 1000]);
  expect(f.post.mock.calls[0]?.[1].event_id).not.toBe(f.post.mock.calls[1]?.[1].event_id);
  f.dispose();
});
it("bounds failed pending evidence and reports saturation without blocking external playback", async () => {
  const f = fixture();
  f.post.mockRejectedValue(Error("offline"));
  for (let i = 0; i < 40; i++) {
    f.listening.beginRadio({ ...station, uuid: "station-" + i });
    f.listening.observe("radio", "playing");
    step(1000);
    f.listening.observe("radio", "idle");
    await f.listening.flush();
  }
  expect(f.listening.pending()).toBeLessThanOrEqual(32);
  expect(f.report.mock.calls.some(([message]) => message.includes("Trop d’écoutes"))).toBe(true);
  f.dispose();
});
it("keeps display labels within the server's byte bound and flushes on cleanup", async () => {
  const f = fixture();
  f.listening.beginRadio({ ...station, name: "é".repeat(600) + "\n" });
  f.listening.observe("radio", "playing");
  step(1500);
  f.dispose();
  await f.listening.flush();
  const body = f.post.mock.calls[0]?.[1];
  expect(new TextEncoder().encode(body?.title).byteLength).toBeLessThanOrEqual(512);
  expect(body?.duration_ms).toBe(1500);
});

it("keeps production old-engine discovery read-only and cached", async () => {
  vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
  const f = fixture({}, true);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(requestAede).toHaveBeenCalledTimes(1);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/v1/status",
    {},
    "GET",
    null,
    "server",
    expect.any(Object),
  );
  expect(f.listening.error()).toBe("");
  expect(f.report).not.toHaveBeenCalled();
  f.dispose();
});
it("does not let a late former-owner write failure block or label the replacement owner's evidence", async () => {
  const f = fixture();
  let fail!: (reason: Error) => void;
  f.post.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await vi.advanceTimersByTimeAsync(0);
  const next = owner("bob");
  f.replace(next);
  f.listening.retire();
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(2000);
  f.listening.observe("radio", "paused");
  fail(Error("former owner's delayed refusal"));
  await f.listening.flush();
  expect(f.post).toHaveBeenCalledTimes(2);
  expect(f.post.mock.calls[1]?.[0].owner).toBe(next);
  expect(f.post.mock.calls[1]?.[1].duration_ms).toBe(2000);
  expect(f.listening.reported()?.scope.owner).toBe(next);
  expect(f.listening.reported()?.revision).toBe(1);
  expect(f.report).not.toHaveBeenCalled();
  expect(f.listening.error()).toBe("");
  f.dispose();
});
it("requires the acknowledgement to preserve its client-declared meaning", async () => {
  const f = fixture();
  f.post.mockResolvedValueOnce({ accepted: true, client_declared: false });
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.listening.pending()).toBe(1);
  expect(f.listening.error()).not.toBe("");
  await f.listening.retry();
  expect(f.post.mock.calls[1]?.[1]).toEqual(f.post.mock.calls[0]?.[1]);
  f.dispose();
});

it("keeps the original source binding when another library view becomes current", async () => {
  const account = owner();
  let source: "server" | "local" = "server";
  const f = fixture({ capture: () => ({ source, owner: account }), session: () => account });
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  source = "local";
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls[0]?.[0].source).toBe("server");
  expect(f.post.mock.calls[0]?.[1].duration_ms).toBe(2000);
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  expect(f.post.mock.calls[1]?.[0].source).toBe("local");
  expect(f.post.mock.calls[1]?.[1].duration_ms).toBe(1000);
  expect(f.post.mock.calls[1]?.[1].event_id).not.toBe(f.post.mock.calls[0]?.[1].event_id);
  f.dispose();
});
it("expires failed evidence visibly instead of submitting an invalid older journal entry", async () => {
  const f = fixture();
  f.post.mockRejectedValue(Error("offline"));
  f.listening.beginRadio(station);
  f.listening.observe("radio", "playing");
  step(1000);
  f.listening.observe("radio", "paused");
  await f.listening.flush();
  step(86_400_001);
  await f.listening.retry();
  expect(f.post).toHaveBeenCalledTimes(1);
  expect(f.listening.pending()).toBe(0);
  expect(f.listening.error()).toContain("expiré");
  f.dispose();
});

it("keeps local statistics preparation failures out of the audio admission path", async () => {
  const f = fixture({
    randomId: () => {
      throw Error("local statistics unavailable");
    },
  });
  expect(() => f.listening.beginRadio(station)).not.toThrow();
  expect(f.listening.error()).toBe("local statistics unavailable");
  expect(() =>
    f.listening.beginPodcast(
      { ...feed, url: "file:///private/feed.xml" },
      { id: "episode", title: "Episode" },
    ),
  ).not.toThrow();
  expect(f.post).not.toHaveBeenCalled();
  f.dispose();
});

it("attributes distinct on-air titles only to the active radio and a compatible authority", async () => {
  const compatible = vi.fn().mockResolvedValue(true);
  const f = fixture({ programmesSupported: compatible });
  try {
    f.listening.beginRadio(station);
    f.listening.observe("radio", "playing");
    for (const label of ["Artist — One", "Artist — One", "Artist — Two"])
      f.listening.broadcast(station.uuid, label);
    f.listening.broadcast("former-station", "Stale");
    step(2000);
    await f.listening.flush();
    expect(f.post.mock.calls[0]?.[1].broadcasts).toEqual(["Artist — One", "Artist — Two"]);
    compatible.mockResolvedValue(false);
    step(1000);
    await f.listening.flush();
    expect(f.post.mock.calls[1]?.[1]).not.toHaveProperty("broadcasts");
  } finally {
    f.dispose();
  }
});

it("keeps a broadcast received while the cumulative report is waiting for capabilities", async () => {
  let admit!: (supported: boolean) => void;
  let requested!: () => void;
  const ready = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const available = new Promise<boolean>((resolve) => {
    admit = resolve;
  });
  const f = fixture({
    programmesSupported: () => {
      requested();
      return available;
    },
  });
  try {
    f.listening.beginRadio(station);
    f.listening.observe("radio", "playing");
    f.listening.broadcast(station.uuid, "Artist — First");
    step(1_000);
    const first = f.listening.flush();
    await ready;
    f.listening.broadcast(station.uuid, "Artist — Last");
    step(1_000);
    const final = f.listening.flush();
    admit(true);
    await Promise.all([first, final]);
    expect(f.post).toHaveBeenCalledOnce();
    expect(f.post.mock.calls[0]?.[1]).toMatchObject({
      duration_ms: 2_000,
      broadcasts: ["Artist — First", "Artist — Last"],
    });
  } finally {
    f.dispose();
  }
});

it("exposes the captured podcast owner for the current card while paused and retires it on login change", () => {
  const account = owner();
  const f = fixture();
  try {
    f.replace(account);
    f.listening.beginPodcast(feed, { id: "example", title: "Example" });
    f.listening.observe("podcast", "playing");
    f.listening.observe("podcast", "paused");
    expect(f.listening.currentOwner("podcast")?.owner).toBe(account);
    expect(f.listening.currentOwner("radio")).toBeUndefined();
    f.replace(owner("bob"));
    f.listening.retire();
    expect(f.listening.currentOwner("podcast")).toBeUndefined();
  } finally {
    f.dispose();
  }
});

it("records a video after playback starts and saves only time spent watching", async () => {
  const f = fixture();
  const scope = { source: "server" as const, owner: owner() };
  f.replace(scope.owner);
  const reference = "release:private album path";
  const video = {
    id: "0000000000000001",
    title: "Concert film",
    artist: "Portishead",
    album: "Magic Doors",
  };
  const play = (status: "playing" | "paused" | "ended" | "idle") =>
    f.listening.observeVideo(scope, reference, video, status);
  try {
    play("idle");
    step(12_000);
    await f.listening.flush();
    expect(f.post).not.toHaveBeenCalled();

    play("playing");
    step(2_000);
    play("paused");
    step(10_000);
    await f.listening.flush();
    const first = f.post.mock.calls[0]?.[1];
    expect(first).toMatchObject({
      kind: "video",
      key: createHash("sha256")
        .update(JSON.stringify([reference, video.id]))
        .digest("hex"),
      title: "Concert film",
      artist: "Portishead",
      album: "Magic Doors",
      duration_ms: 2_000,
    });

    play("playing");
    step(5_000);
    play("ended");
    await f.listening.flush();
    expect(f.post.mock.calls[1]?.[1]).toMatchObject({
      event_id: first?.event_id,
      duration_ms: 7_000,
    });

    play("playing");
    step(1_000);
    play("idle");
    await f.listening.flush();
    expect(f.post.mock.calls[2]?.[1]).toMatchObject({ duration_ms: 1_000 });
    expect(f.post.mock.calls[2]?.[1].event_id).not.toBe(first?.event_id);

    let acknowledge!: (result: { accepted: boolean; client_declared: boolean }) => void;
    f.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          acknowledge = resolve;
        }),
    );
    play("playing");
    step(1_250);
    const saving = f.listening.suspend();
    expect(saving).toBeInstanceOf(Promise);
    step(5_000);
    await vi.waitFor(() => expect(f.post).toHaveBeenCalledTimes(4));
    const observed = vi.fn();
    void saving?.then(observed);
    expect(f.post.mock.calls[3]?.[1]).toMatchObject({ duration_ms: 1_250 });
    expect(observed).not.toHaveBeenCalled();
    acknowledge({ accepted: true, client_declared: true });
    await saving;
    expect(observed).toHaveBeenCalledOnce();
  } finally {
    f.dispose();
  }
});

it("keeps recording clips on older engines that accept only the video title", async () => {
  const f = fixture({ programmesSupported: async () => false });
  const scope = { source: "server" as const, owner: owner() };
  f.replace(scope.owner);
  try {
    const clip = { id: "clip", title: "Silence", artist: "Portishead", album: "Magic Doors" };
    f.listening.observeVideo(scope, "release:fixture", clip, "playing");
    step(2000);
    await f.listening.flush();
    const report = f.post.mock.calls[0]?.[1];
    expect(report).toMatchObject({ kind: "video", title: "Silence", duration_ms: 2000 });
    expect(report).not.toHaveProperty("artist");
    expect(report).not.toHaveProperty("album");
  } finally {
    f.dispose();
  }
});
