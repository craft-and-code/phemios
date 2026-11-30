import { afterEach, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import { createRadioPlayback } from "../radio/playback";
import { createPodcastPlayback } from "../podcasts/playback";
import { feed } from "../podcasts/test-fixtures";
import { createMediaDsp, dspMedia } from "./media-dsp";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  getRuntimeInfo: async () => ({ capabilities: ["media_dsp_f64_v1"] }),
  mediaDspRequest: vi.fn(),
}));
const owner: AccountSession = {
  server: "https://fictional.example",
  nativeSession: "7",
  account: { id: "one", username: "One", role: "user" },
};
const ready = {
  revision: 1,
  ready: true,
  suspended: false,
  inputRate: 48000,
  outputRate: 48000,
  processedFrames: 0,
  error: "",
};
let dispose = () => {};
afterEach(() => {
  dispose();
  vi.useRealTimers();
});
function setup() {
  vi.useFakeTimers();
  const [session, setSession] = createSignal<AccountSession | undefined>(owner);
  const [policy, setPolicy] = createSignal("dsp");
  const [profileRevision, setProfileRevision] = createSignal(0);
  const profile = vi.fn(async () => "fictional validated profile");
  const close = vi.fn();
  const prime = vi.fn(async () => close);
  const call = vi.fn(async (_source: string, _owner: AccountSession, action: { kind: string }) =>
    action.kind === "stop" ? { ...ready, ready: false, revision: 0 } : ready,
  );
  const pause = vi.fn(async () => {}),
    error = vi.fn();
  const controller = createRoot((end) => {
    dispose = end;
    return createMediaDsp({
      owner: session,
      source: () => "local",
      device: () => "",
      policy,
      volume: async () => 0.4,
      profile,
      revision: profileRevision,
      prime,
      call,
      pause,
      error,
    });
  });
  return {
    controller,
    session,
    setSession,
    setPolicy,
    setProfileRevision,
    profile,
    call,
    prime,
    close,
    pause,
    error,
  };
}
it("arms the float64 path before play and applies media gain exactly once", async () => {
  const f = setup();
  await f.controller.prepare();
  const raw = { volume: vi.fn(), play: vi.fn(async () => {}) };
  const media = dspMedia(() => raw, f.controller)();
  media.volume(0.25);
  await media.play();
  expect(f.prime).toHaveBeenCalledOnce();
  expect(f.call.mock.calls[0]?.[2]).toMatchObject({ kind: "prepare", policy: "dsp" });
  expect(f.call).toHaveBeenLastCalledWith("local", owner, {
    kind: "volume",
    revision: 1,
    value: 0.25,
  });
  expect(raw.volume).toHaveBeenLastCalledWith(1);
  expect(raw.play).toHaveBeenCalledOnce();
});
it("refuses original-word output before capture or output preparation", async () => {
  const f = setup();
  for (const policy of ["dop", "bit-perfect"]) {
    f.setPolicy(policy);
    await expect(f.controller.prepare()).rejects.toThrow(/PCM/);
  }
  expect(f.prime).not.toHaveBeenCalled();
  expect(f.call).not.toHaveBeenCalled();
});
it("retires a delayed prepare reply against its captured owner without publishing into the successor", async () => {
  const f = setup();
  let finish!: (value: typeof ready) => void;
  f.call.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.controller.prepare();
  await vi.waitFor(() => expect(f.call).toHaveBeenCalled());
  f.setSession({ ...owner, nativeSession: "8", account: { ...owner.account, id: "two" } });
  finish(ready);
  await pending;
  expect(f.controller.processing()).toBe(false);
  expect(f.call).toHaveBeenLastCalledWith("local", owner, { kind: "stop", revision: 1 });
  expect(f.close).toHaveBeenCalled();
  expect(f.error).not.toHaveBeenCalled();
});
it("pauses the media before releasing a failed capture so its raw audio cannot escape", async () => {
  const f = setup();
  await f.controller.prepare();
  f.call.mockImplementationOnce(async () => ({
    ...ready,
    ready: false,
    error: "output interrupted",
  }));
  await vi.advanceTimersByTimeAsync(500);
  expect(f.pause).toHaveBeenCalledOnce();
  expect(f.error).toHaveBeenCalledWith("output interrupted");
  expect(f.call).toHaveBeenLastCalledWith("local", owner, { kind: "stop", revision: 1 });
});

it("reads the current account profile before preparation and publishes later DSP edits to that lease", async () => {
  const f = setup();
  f.profile.mockResolvedValue("current account profile");
  await f.controller.prepare();
  expect(f.call.mock.calls[0]?.[2]).toMatchObject({
    kind: "prepare",
    profile: "current account profile",
  });
  f.profile.mockResolvedValue("updated live profile");
  f.setProfileRevision(1);
  await vi.waitFor(() =>
    expect(f.call).toHaveBeenLastCalledWith("local", owner, {
      kind: "profile",
      revision: 1,
      profile: "updated live profile",
      policy: "dsp",
    }),
  );
});
it("never starts raw audio while native preparation is absent", async () => {
  const f = setup();
  const raw = { volume: vi.fn(), play: vi.fn(async () => {}) };
  await expect(dspMedia(() => raw, f.controller)().play()).rejects.toThrow(/DSP/);
  expect(raw.play).not.toHaveBeenCalled();
});
it("stops processed media when its policy changes to an original-word route", async () => {
  const f = setup();
  await f.controller.prepare();
  f.setPolicy("dop");
  await vi.waitFor(() => expect(f.controller.processing()).toBe(false));
  expect(f.pause).toHaveBeenCalledOnce();
  expect(f.error).toHaveBeenCalledWith(expect.stringContaining("PCM"));
  expect(f.call).toHaveBeenLastCalledWith("local", owner, { kind: "stop", revision: 1 });
});
it("does not let a retiring account's delayed failure block the successor's health check", async () => {
  const f = setup();
  await f.controller.prepare();
  let finishPause!: () => void;
  f.pause.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishPause = resolve;
      }),
  );
  f.call.mockImplementationOnce(async () => ({ ...ready, error: "old output failure" }));
  await vi.advanceTimersByTimeAsync(500);
  expect(f.pause).toHaveBeenCalledOnce();
  const next = { ...owner, nativeSession: "8", account: { ...owner.account, id: "two" } };
  f.setSession(next);
  await f.controller.prepare();
  f.call.mockImplementationOnce(async () => ({ ...ready, error: "new output failure" }));
  await vi.advanceTimersByTimeAsync(500);
  expect(f.error).toHaveBeenCalledWith("new output failure");
  expect(f.error).not.toHaveBeenCalledWith("old output failure");
  finishPause();
  await Promise.resolve();
});
it("keeps sleep fades in the native gain instead of attenuating the decoded input twice", async () => {
  const f = setup();
  await f.controller.prepare();
  const raw = { volume: vi.fn(), fadeVolume: vi.fn(), play: vi.fn(async () => {}) };
  const media = dspMedia(() => raw, f.controller)();
  media.fadeVolume(0.2, 4000);
  await f.controller.settled();
  expect(raw.fadeVolume).not.toHaveBeenCalled();
  expect(raw.volume).toHaveBeenLastCalledWith(1);
  expect(f.call).toHaveBeenLastCalledWith("local", owner, {
    kind: "volume",
    revision: 1,
    value: 0.2,
  });
});

it.each(
  (["start", "resume"] as const).flatMap((phase) =>
    (["pause", "stop"] as const).map((action) => ({ phase, action })),
  ),
)("a podcast $phase waiting for DSP cannot play after $action", async ({ phase, action }) => {
  const f = setup();
  await f.controller.prepare();
  let finish!: () => void;
  const voices: { play: ReturnType<typeof vi.fn> }[] = [];
  const createMedia = dspMedia(() => {
    const raw = {
      volume: vi.fn(),
      play: vi.fn(async () => {}),
      pause: vi.fn(),
      release: vi.fn(),
      source: vi.fn(),
      seek: vi.fn(),
      callbacks: vi.fn(),
    };
    voices.push(raw);
    return raw;
  }, f.controller);
  let player!: ReturnType<typeof createPodcastPlayback>;
  const cleanup = createRoot((end) => {
    player = createPodcastPlayback(async () => {}, createMedia);
    return end;
  });
  try {
    if (phase === "resume") {
      await player.start(feed, feed.episodes[0]!);
      player.pause();
      voices[0]!.play.mockClear();
    }
    const settled = vi.spyOn(f.controller, "settled").mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          finish = done;
        }),
    );
    const pending = phase === "start" ? player.start(feed, feed.episodes[0]!) : player.resume();
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
    player[action]();
    finish();
    await pending;
    expect(voices[0]!.play).not.toHaveBeenCalled();
    expect(player.status()).toBe(action === "pause" ? "paused" : "idle");
    if (action === "stop") await player.start(feed, feed.episodes[0]!);
    else await player.resume();
    expect(voices.at(-1)!.play).toHaveBeenCalledOnce();
  } finally {
    cleanup();
  }
});

it("a radio waiting for DSP cannot start after the controller is stopped", async () => {
  const f = setup();
  await f.controller.prepare();
  let finish!: () => void;
  const settled = vi.spyOn(f.controller, "settled").mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        finish = done;
      }),
  );
  const raw = {
    volume: vi.fn(),
    play: vi.fn(async () => {}),
    release: vi.fn(),
    source: vi.fn(),
    playedMs: () => 0,
    callbacks: vi.fn(),
  };
  let player!: ReturnType<typeof createRadioPlayback>;
  const cleanup = createRoot((end) => {
    player = createRadioPlayback(
      async (id) => ({ stationuuid: id, url: "https://radio.example/live.mp3" }),
      async () => {},
      dspMedia(() => raw, f.controller),
    );
    return end;
  });
  try {
    const starting = player.start({
      uuid: "12345678-1234-1234-1234-123456789012",
      name: "Fixture radio",
      country: "France",
      codec: "MP3",
      bitrate: 128,
      tags: "rock",
    });
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
    player.stop();
    finish();
    await starting;
    expect(raw.play).not.toHaveBeenCalled();
    expect(raw.release).toHaveBeenCalledOnce();
    expect(player.status()).toBe("idle");
  } finally {
    cleanup();
  }
});
