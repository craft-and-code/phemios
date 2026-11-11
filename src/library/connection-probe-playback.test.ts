import { expect, it, vi } from "vitest";
import { pauseForConnectionProbe } from "./connection-probe-playback";
import { idlePlayback, type PlaybackState } from "./playback-state";
function fixture() {
  let state: PlaybackState = {
      ...idlePlayback,
      status: "playing",
      reference: "track:fixture",
      queue_id: 1,
      position_ms: 1200,
    },
    revision = 0;
  const player = {
    state: () => state,
    nativeState: () => state,
    busy: () => false,
    seeking: () => false,
    device: () => "",
    policy: () => "dsp",
    transportRevision: () => revision,
    action: vi.fn(async (action: string) => {
      revision++;
      state = { ...state, status: action === "pause" ? "paused" : "playing" };
      return true;
    }),
  };
  const media = () => {
    let status: "idle" | "playing" | "paused" = "idle",
      revision = 0;
    return {
      status: () => status,
      setStatus: (value: typeof status) => {
        status = value;
        revision++;
      },
      pause: vi.fn(() => {
        status = "paused";
        revision++;
      }),
      resume: vi.fn(async () => {
        status = "playing";
        revision++;
      }),
      sleepIdentity: () => String(revision),
    };
  };
  return {
    player,
    radio: media(),
    podcast: media(),
    networkAudio: { active: () => false },
    change: (patch: Partial<PlaybackState>) => {
      state = { ...state, ...patch };
    },
  };
}
it("pauses and resumes the same native occurrence without changing its position", async () => {
  const ports = fixture();
  const lease = await pauseForConnectionProbe(ports);
  expect(ports.player.state().status).toBe("paused");
  expect(lease?.current()).toBe(true);
  await lease?.resume();
  expect(ports.player.action.mock.calls.map(([command]) => command)).toEqual(["pause", "resume"]);
  expect(ports.player.state().position_ms).toBe(1200);
});
it("never captures an already paused voice or resumes after a seek, replacement or manual transport operation", async () => {
  const ports = fixture();
  ports.change({ status: "paused" });
  expect(await pauseForConnectionProbe(ports)).toBeUndefined();
  expect(ports.player.action).not.toHaveBeenCalled();
  ports.change({ status: "playing" });
  const lease = await pauseForConnectionProbe(ports);
  ports.change({ position_ms: 3000 });
  expect(lease?.current()).toBe(false);
  ports.change({ position_ms: 1200, queue_id: 2 });
  expect(lease?.current()).toBe(false);
  ports.change({ queue_id: 1 });
  await ports.player.action("pause");
  expect(lease?.current()).toBe(false);
});
it("refuses a test when pause is unsupported or unconfirmed", async () => {
  const ports = fixture();
  ports.networkAudio.active = () => true;
  await expect(pauseForConnectionProbe(ports)).rejects.toThrow("lecteur réseau");
  expect(ports.player.action).not.toHaveBeenCalled();
  ports.networkAudio.active = () => false;
  ports.player.action.mockResolvedValueOnce(false);
  await expect(pauseForConnectionProbe(ports)).rejects.toThrow("confirmée");
});

it.each(["radio", "podcast"] as const)(
  "uses the existing %s pause/resume and retires a later user choice",
  async (kind) => {
    const ports = fixture();
    ports.change({ status: "paused" });
    ports[kind].setStatus("playing");
    const lease = await pauseForConnectionProbe(ports);
    expect(ports[kind].status()).toBe("paused");
    expect(lease?.current()).toBe(true);
    await lease?.resume();
    expect(ports[kind].resume).toHaveBeenCalledTimes(1);
    expect(ports.player.action).not.toHaveBeenCalled();
    expect(lease?.current()).toBe(false);
  },
);

it("pauses one queued radio even when the mixed player also displays it as playing", async () => {
  const ports = fixture();
  ports.change({ status: "paused" });
  ports.radio.setStatus("playing");
  ports.player.state = () => ({
    ...ports.player.nativeState(),
    status: ports.radio.status(),
    reference: "radio:fixture",
  });
  const lease = await pauseForConnectionProbe(ports);
  expect(ports.radio.pause).toHaveBeenCalledOnce();
  expect(lease?.current()).toBe(true);
  await lease?.resume();
  expect(ports.radio.resume).toHaveBeenCalledOnce();
  expect(ports.player.action).not.toHaveBeenCalled();
});
