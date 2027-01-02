import { albumVideoQueueRows } from "./album-video-model";
import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { playbackControl } from "../platform/desktop";
import { currentHistoryListen } from "./history-current";
import { createMixedQueue } from "./mixed-queue";
import type { createPlayback } from "./playback";
import { createRadioPlayback } from "../radio/playback";
import { createParentalMedia } from "./parental-media";
import type { SourceId } from "./sources";
import type { ExternalParentalMedia } from "./parental-access";
import type { AccountSession } from "./server";
import { type PlaybackState, idlePlayback } from "./playback-state";
import type { PlayableSelection } from "./playback-selection";
import { createAlbumVideoPlayback } from "./album-video-playback";
import type { AlbumVideoList } from "./album-video";
import type { Album } from "./types";
vi.mock("../platform/desktop", () => ({ playbackControl: vi.fn(async () => true) }));
afterEach(() => vi.unstubAllGlobals());
const station = {
  uuid: "12345678-1234-4234-8234-123456789abc",
  name: "Example Radio",
  country: "France",
  tags: "rock",
  codec: "MP3",
  bitrate: 128,
};
const track = (title: string): PlayableSelection => ({
  reference: `track:@phemios/local/${title}`,
  title,
  artist: "Artist",
  album: null,
  number: 1,
  albumTotal: 1,
});
const settle = async () => {
  for (let i = 0; i < 24; i++) await Promise.resolve();
};
function fixture(options?: {
  source?: () => SourceId;
  radio?: (
    queue: () => ReturnType<typeof createMixedQueue>,
  ) => ReturnType<typeof createRadioPlayback>;
  video?: () => ReturnType<typeof createAlbumVideoPlayback>;
}) {
  const [owner, setOwner] = createSignal({
    server: "https://example.org",
    account: { id: "one", username: "one", role: "user" },
  });
  const [seeking, setSeeking] = createSignal(false);
  const initial = [track("a"), track("b")];
  const [native, setNative] = createSignal<PlaybackState>({
    ...idlePlayback,
    status: "playing",
    reference: initial[0]!.reference,
    index: 0,
    queue: [0, 1],
    total: 2,
    queue_id: 10,
  });
  const [radioStatus, setRadioStatus] = createSignal<"idle" | "playing" | "paused">("idle");
  let queue: ReturnType<typeof createMixedQueue>;
  const start = vi.fn(async (rows: PlayableSelection[], position = 0) => {
    queue.beforeMusicStart();
    setNative({
      ...native(),
      queue_id: native().queue_id + 1,
      reference: rows[0]!.reference,
      index: 0,
      queue: rows.map((_, i) => i),
      total: rows.length,
      status: "playing",
      position_ms: position,
    });
  });
  const music = {
    state: native,
    queue: vi.fn(() => initial.map((r, index) => ({ ...r, index }))),
    busy: () => false,
    appending: () => false,
    error: () => "",
    device: () => "output",
    isCd: () => false,
    canStart: () => true,
    current: () => initial[native().index],
    seekPosition: () => native().position_ms,
    committedSeekPosition: () => native().position_ms,
    startPreparedSelection: start,
    pauseForHandoff: vi.fn(async () => {}),
    action: vi.fn(async () => true),
    clearQueue: vi.fn(async () => true),
    removeOccurrence: vi.fn(async () => true),
    seeking,
    canTogglePlayback: () => true,
  } as unknown as ReturnType<typeof createPlayback>;
  const playRadio = vi.fn(async () => {
    setRadioStatus("playing");
    setNative({ ...native(), status: "paused" });
  });
  const fakeRadio = {
    start: playRadio,
    status: radioStatus,
    station: () => station,
    error: () => "",
    stop: () => setRadioStatus("idle"),
    pause: () => setRadioStatus("paused"),
    resume: async () => setRadioStatus("playing"),
  } as unknown as ReturnType<typeof createRadioPlayback>;
  const radio = options?.radio?.(() => queue) ?? fakeRadio;
  queue = createMixedQueue(music, {
    radio: () => radio,
    ...(options?.video ? { video: options.video } : {}),
    source: options?.source ?? (() => "local"),
    session: () => owner(),
    scope: () => "open",
  });
  return {
    queue,
    music,
    native,
    setNative,
    setSeeking,
    start,
    playRadio,
    setOwner,
    owner,
    remove: music.removeOccurrence,
    clear: music.clearQueue,
    nativeQueue: music.queue,
    nativeAction: vi.mocked(music.action),
    radio,
  };
}
it("keeps live music untouched, appends in source order, hands EOF to radio and Next back to native music", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    expect(f.start).not.toHaveBeenCalled();
    expect(f.playRadio).not.toHaveBeenCalled();
    f.queue.deferAppend([track("c")]);
    expect(f.queue.queue().map((r) => r.title)).toEqual(["a", "b", "Example Radio", "c"]);
    f.setNative({ ...f.native(), status: "ended", index: 1, reference: track("b").reference });
    await settle();
    expect(f.playRadio).toHaveBeenCalledOnce();
    expect(f.queue.current()?.radio?.uuid).toBe(station.uuid);
    await f.queue.action("next");
    expect(f.start).toHaveBeenLastCalledWith([expect.objectContaining({ title: "c" })], 0);
    expect(f.queue.current()?.title).toBe("c");
    expect(f.queue.state().index).toBe(3);
    dispose();
  });
});
it("keeps duplicate station occurrences distinct and retires a replaced account", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    await f.queue.appendRadio(station);
    expect(new Set(f.queue.queue().map((r) => r.index)).size).toBe(4);
    const radio = f.queue.queue()[2]!;
    await f.queue.playQueueOccurrence(radio.index);
    expect(f.playRadio).toHaveBeenCalledOnce();
    f.setOwner({
      server: "https://example.org",
      account: { id: "two", username: "two", role: "user" },
    });
    await settle();
    expect(f.queue.activeMixedQueue()).toBe(false);
    dispose();
  });
});
it("does not advance a queue interrupted by a directly selected radio", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.queue.beforeRadioStart();
    f.setNative({ ...f.native(), status: "ended", index: 1, reference: track("b").reference });
    await settle();
    expect(f.playRadio).not.toHaveBeenCalled();
    expect(f.queue.activeMixedQueue()).toBe(true);
    dispose();
  });
});

it("never starts radio merely by appending to an already ended native queue", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    f.setNative({ ...f.native(), status: "ended", index: 1, reference: track("b").reference });
    await f.queue.appendRadio(station);
    await settle();
    expect(f.playRadio).not.toHaveBeenCalled();
    await f.queue.playQueueOccurrence(2);
    expect(f.playRadio).toHaveBeenCalledOnce();
    dispose();
  });
});

it("restores a mixed queue paused without resolving or playing its station", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", new EventTarget());
  const first = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  await first.queue.appendRadio(station);
  first.queue.deferAppend([track("c")]);
  await first.queue.playQueueOccurrence(2);
  await settle();
  first.queue.flushMixedQueue();
  first.dispose();
  const second = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  expect(second.queue.queue().map((row) => row.title)).toEqual(["a", "b", "Example Radio", "c"]);
  expect(second.queue.state().status).toBe("idle");
  expect(second.queue.canStep(-1)).toBe(true);
  expect(second.queue.canStep(1)).toBe(true);
  expect(second.playRadio).not.toHaveBeenCalled();
  await second.queue.action("previous");
  expect(second.queue.current()?.reference).toBe(track("b").reference);
  expect(second.queue.state().status).toBe("idle");
  expect(second.start).not.toHaveBeenCalled();
  expect(second.playRadio).not.toHaveBeenCalled();
  await second.queue.action("next");
  expect(second.queue.current()?.radio?.uuid).toBe(station.uuid);
  expect(second.queue.state().status).toBe("idle");
  expect(second.playRadio).not.toHaveBeenCalled();
  await second.queue.togglePlayback();
  expect(second.playRadio).toHaveBeenCalledOnce();
  await second.queue.action("previous");
  expect(second.start.mock.calls.at(-1)?.[0][0]?.reference).toBe(track("b").reference);
  second.dispose();
});

it("stops a final live station on Next while retaining the queue", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    await f.queue.playQueueOccurrence(2);
    await f.queue.action("next");
    expect(f.queue.state().status).toBe("idle");
    expect(f.queue.queue()).toHaveLength(3);
    dispose();
  });
});

it("keeps native repeat-one while a station is waiting behind music", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    f.setNative({ ...f.native(), repeat: "one" });
    await f.queue.appendRadio(station);
    expect(playbackControl).toHaveBeenLastCalledWith("repeat", "one");
    expect(f.queue.repeatOverride()).toBe("one");
    dispose();
  });
});
it("persists reordered and removed occurrences by their stable slots", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  vi.stubGlobal("window", new EventTarget());
  const first = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  await first.queue.appendRadio(station);
  first.queue.deferAppend([track("c")]);
  await first.queue.playQueueOccurrence(2);
  await first.queue.action("queue", {
    queue_id: first.queue.state().queue_id,
    order: [1, 0, 2, 3],
  });
  await first.queue.removeOccurrence(0);
  await settle();
  first.queue.flushMixedQueue();
  expect(first.queue.error()).toBe("");
  first.dispose();
  const second = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  expect(second.queue.queue().map((r) => r.title)).toEqual(["b", "Example Radio", "c"]);
  expect(second.queue.current()?.radio?.uuid).toBe(station.uuid);
  expect(second.playRadio).not.toHaveBeenCalled();
  second.dispose();
});

it("defers edits to an interrupted music run until explicitly returning to its queue", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.queue.deferAppend([track("c")]);
    f.queue.beforeRadioStart();
    f.setNative({ ...f.native(), status: "paused", position_ms: 1234 });
    await f.queue.action("queue", { queue_id: f.queue.state().queue_id, order: [0, 2, 1, 3] });
    expect(f.start).not.toHaveBeenCalled();
    await f.queue.removeOccurrence(1);
    expect(f.remove).not.toHaveBeenCalled();
    await f.queue.togglePlayback();
    expect(f.start).toHaveBeenLastCalledWith([expect.objectContaining({ title: "a" })], 1234);
    dispose();
  });
});

it("does not start another source when removing the interrupted queue's current occurrence", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.queue.beforeRadioStart();
    f.setNative({ ...f.native(), status: "paused", position_ms: 1234 });
    await f.queue.removeOccurrence(0);
    expect(f.start).not.toHaveBeenCalled();
    expect(f.queue.current()?.title).toBe("b");
    await f.queue.togglePlayback();
    expect(f.start).toHaveBeenLastCalledWith([expect.objectContaining({ title: "b" })], 0);
    dispose();
  });
});

it("does not turn a paused queue edit into an unsolicited playback start", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.queue.deferAppend([track("c")]);
    f.setNative({ ...f.native(), status: "paused", position_ms: 2345 });
    await f.queue.action("queue", { queue_id: f.queue.state().queue_id, order: [0, 2, 1, 3] });
    expect(f.start).not.toHaveBeenCalled();
    await f.queue.togglePlayback();
    expect(f.start).toHaveBeenLastCalledWith([expect.objectContaining({ title: "a" })], 2345);
    dispose();
  });
});

it("keeps paused music paused when its current occurrence is removed", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.setNative({ ...f.native(), status: "paused", position_ms: 2345 });
    await f.queue.removeOccurrence(0);
    expect(f.start).not.toHaveBeenCalled();
    expect(f.queue.current()?.title).toBe("b");
    await f.queue.togglePlayback();
    expect(f.start).toHaveBeenLastCalledWith([expect.objectContaining({ title: "b" })], 0);
    dispose();
  });
});

it.each([false, true])(
  "retires a direct-source interruption before a new music queue (previous queue: %s)",
  async (hadQueue) => {
    await createRoot(async (dispose) => {
      const f = fixture();
      await settle();
      if (hadQueue) await f.queue.appendRadio(station);
      f.queue.beforeRadioStart();
      f.queue.beforeMusicStart();
      await f.queue.appendRadio(station);
      f.setNative({ ...f.native(), status: "ended", index: 1, reference: track("b").reference });
      await settle();
      expect(f.playRadio).toHaveBeenCalledOnce();
      dispose();
    });
  },
);

it("presents only the restored mixed occurrence's cursor until another track starts", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", new EventTarget());
  const first = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  await first.queue.appendRadio(station);
  first.queue.deferAppend([track("c")]);
  await first.queue.playQueueOccurrence(1);
  first.setNative({ ...first.native(), position_ms: 12345, duration_ms: 90000 });
  await settle();
  first.queue.flushMixedQueue();
  first.dispose();
  const second = createRoot((dispose) => ({ ...fixture(), dispose }));
  try {
    await settle();
    second.setNative({ ...second.native(), status: "idle", position_ms: 12345 });
    expect(second.queue.current()?.title).toBe("b");
    expect(second.queue.seekPosition()).toBe(12345);
    for (const direction of ["previous", "next"] as const) {
      await second.queue.action(direction);
      const original = direction === "next";
      expect(second.queue.current()?.title).toBe(original ? "b" : "a");
      expect(second.queue.state().position_ms).toBe(original ? 12345 : 0);
      expect(second.queue.seekPosition()).toBe(original ? 12345 : 0);
    }
    expect(second.start).not.toHaveBeenCalled();
    expect(second.playRadio).not.toHaveBeenCalled();
    await second.queue.action("previous");
    await second.queue.togglePlayback();
    expect(second.start.mock.calls.at(-1)?.[1]).toBe(0);
    second.setNative({ ...second.native(), status: "paused", position_ms: 4321 });
    await second.queue.action("next");
    expect(second.queue.current()?.title).toBe("b");
    expect(second.queue.state().position_ms).toBe(0);
    expect(second.queue.seekPosition()).toBe(0);
    expect(second.playRadio).not.toHaveBeenCalled();
  } finally {
    second.dispose();
  }
});

it("retains the mixed queue when native clearing is refused and can retry it", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    const before = f.queue.queue();
    let refused!: (cleared: boolean) => void;
    vi.mocked(f.clear).mockReturnValueOnce(
      new Promise((resolve) => {
        refused = resolve;
      }),
    );
    const pending = f.queue.clearQueue();
    expect(f.queue.busy()).toBe(true);
    expect(await f.queue.clearQueue()).toBe(false);
    expect(f.clear).toHaveBeenCalledOnce();
    refused(false);
    expect(await pending).toBe(false);
    expect(f.queue.queue()).toEqual(before);
    expect(f.queue.activeMixedQueue()).toBe(true);
    expect(await f.queue.clearQueue()).toBe(true);
    expect(f.queue.activeMixedQueue()).toBe(false);
    dispose();
  });
});

it("keeps a prepared mixed visit idle after a refused start and retries its retained offset", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", new EventTarget());
  const first = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  await first.queue.appendRadio(station);
  first.setNative({ ...first.native(), position_ms: 12345, duration_ms: 90000 });
  await settle();
  first.queue.flushMixedQueue();
  first.dispose();
  const second = createRoot((dispose) => ({ ...fixture(), dispose }));
  try {
    await settle();
    second.setNative({ ...second.native(), status: "idle", position_ms: 0 });
    second.start.mockRejectedValueOnce(new Error("Start refused"));
    await second.queue.togglePlayback();
    expect(second.queue.error()).toContain("Start refused");
    expect(second.queue.state().status).toBe("idle");
    expect(second.queue.seekPosition()).toBe(12345);
    await second.queue.togglePlayback();
    expect(second.start).toHaveBeenCalledTimes(2);
    expect(second.start.mock.calls[1]?.[1]).toBe(12345);
  } finally {
    second.dispose();
  }
});

it("keeps the current mixed occurrence when the next music run refuses admission", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.start.mockRejectedValueOnce(new Error("Start refused"));
    await f.queue.playQueueOccurrence(1);
    expect(f.queue.error()).toContain("Start refused");
    expect(f.queue.current()?.title).toBe("a");
    expect(f.queue.state().status).toBe("playing");
    expect(f.queue.state().reference).toBe(track("a").reference);
    dispose();
  });
});

it("clears a radio-only queue without requiring a nonexistent native visit", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    vi.mocked(f.nativeQueue).mockReturnValue([]);
    f.setNative({ ...idlePlayback });
    await f.queue.appendRadio(station);
    expect(f.queue.queue()).toHaveLength(1);
    expect(await f.queue.clearQueue()).toBe(true);
    expect(f.queue.activeMixedQueue()).toBe(false);
    expect(f.clear).not.toHaveBeenCalled();
    dispose();
  });
});

it("zeros a replacement cursor when removing a restored occurrence after interruption", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", new EventTarget());
  const first = createRoot((dispose) => ({ ...fixture(), dispose }));
  await settle();
  await first.queue.appendRadio(station);
  first.setNative({ ...first.native(), position_ms: 12345, duration_ms: 90000 });
  await settle();
  first.queue.flushMixedQueue();
  first.dispose();
  const second = createRoot((dispose) => ({ ...fixture(), dispose }));
  try {
    await settle();
    second.queue.suspendMixedQueue();
    expect(await second.queue.removeOccurrence(0)).toBe(true);
    expect(second.queue.current()?.title).toBe("b");
    expect(second.queue.state().position_ms).toBe(0);
    expect(second.queue.seekPosition()).toBe(0);
    expect(second.start).not.toHaveBeenCalled();
  } finally {
    second.dispose();
  }
});

it("retains the final mixed occurrence when its native queue refuses removal", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    expect(await f.queue.removeOccurrence(2)).toBe(true);
    expect(await f.queue.removeOccurrence(1)).toBe(true);
    vi.mocked(f.clear).mockResolvedValueOnce(false);
    expect(await f.queue.removeOccurrence(0)).toBe(false);
    expect(f.queue.activeMixedQueue()).toBe(true);
    expect(f.queue.queue().map((row) => row.title)).toEqual(["a"]);
    expect(await f.queue.removeOccurrence(0)).toBe(true);
    expect(f.queue.activeMixedQueue()).toBe(false);
    dispose();
  });
});

it("prepares a duplicate occurrence at zero when the paused occurrence is removed", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    vi.mocked(f.nativeQueue).mockReturnValue([0, 1].map((index) => ({ ...track("a"), index })));
    f.setNative({ ...f.native(), status: "paused", position_ms: 12345, duration_ms: 90000 });
    await f.queue.appendRadio(station);
    expect(await f.queue.removeOccurrence(0)).toBe(true);
    expect(f.queue.state().index).toBe(1);
    expect(f.queue.state().position_ms).toBe(0);
    expect(f.queue.seekPosition()).toBe(0);
    expect(f.start).not.toHaveBeenCalled();
    await f.queue.togglePlayback();
    expect(f.start.mock.calls[0]?.[1]).toBe(0);
    dispose();
  });
});
it("keeps a stopped mixed cursor editable without starting audio", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await settle();
    await f.queue.appendRadio(station);
    f.setNative({ ...f.native(), position_ms: 12000, duration_ms: 90000 });
    await f.queue.action("stop");
    expect(f.queue.state().status).toBe("idle");
    expect(f.queue.seekPosition()).toBe(12000);
    await f.queue.seek(44000);
    expect(f.queue.seekPosition()).toBe(44000);
    expect(f.start).not.toHaveBeenCalled();
    await f.queue.togglePlayback();
    expect(f.start.mock.calls.at(-1)?.[1]).toBe(44000);
    dispose();
  });
});

it("retains the final native cursor rather than the last visible mixed-queue snapshot", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      await f.queue.appendRadio(station);
      f.setNative({ ...f.native(), position_ms: 3000, duration_ms: 90000 });
      f.nativeAction.mockImplementationOnce(async () => {
        f.setNative({
          ...f.native(),
          status: "idle",
          reference: track("b").reference,
          index: 1,
          queue_id: 11,
          position_ms: 150,
          duration_ms: 60000,
        });
        return true;
      });
      await f.queue.action("stop");
      expect(f.queue.current()?.title).toBe("b");
      expect(f.queue.seekPosition()).toBe(150);
      await f.queue.togglePlayback();
      expect(f.start).toHaveBeenCalledWith([expect.objectContaining({ title: "b" })], 150);
    } finally {
      dispose();
    }
  });
});

it("does not overwrite an edited stopped mixed cursor or a prepared neighbour on another Stop", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      await f.queue.appendRadio(station);
      f.setNative({ ...f.native(), position_ms: 12000, duration_ms: 90000 });
      await f.queue.action("stop");
      await f.queue.seek(44000);
      await f.queue.action("stop");
      expect(f.queue.seekPosition()).toBe(44000);
      await f.queue.action("next");
      expect(f.queue.current()?.title).toBe("b");
      expect(f.queue.seekPosition()).toBe(0);
      await f.queue.action("stop");
      expect(f.queue.seekPosition()).toBe(0);
      expect(f.start).not.toHaveBeenCalled();
      await f.queue.togglePlayback();
      expect(f.start.mock.calls.at(-1)?.[1]).toBe(0);
    } finally {
      dispose();
    }
  });
});

it("preserves an idle music cursor when promoting its queue with a radio", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      f.setNative({ ...f.native(), status: "idle", position_ms: 23000, duration_ms: 90000 });
      await f.queue.appendRadio(station);
      expect(f.start).not.toHaveBeenCalled();
      expect(f.queue.seekPosition()).toBe(23000);
      await f.queue.togglePlayback();
      expect(f.start.mock.calls.at(-1)?.[1]).toBe(23000);
    } finally {
      dispose();
    }
  });
});
it("resumes a prepared mixed cursor through the explicit resume command", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      await f.queue.appendRadio(station);
      f.setNative({ ...f.native(), position_ms: 12000, duration_ms: 90000 });
      await f.queue.action("stop");
      await f.queue.seek(44000);
      f.start.mockRejectedValueOnce(Error("Start refused"));
      expect(await f.queue.action("resume")).toBe(false);
      expect(f.queue.seekPosition()).toBe(44000);
      expect(await f.queue.action("resume")).toBe(true);
      expect(f.start.mock.calls.at(-1)?.[1]).toBe(44000);
    } finally {
      dispose();
    }
  });
});

it("starts a saved radio/music collection through source boundaries without sending radio IDs to native audio", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    const radio = {
      ...track("radio"),
      reference: `radio:@phemios/local/${station.uuid}`,
      radio: station,
    };
    await f.queue.startMixedSelection([track("collection-a"), radio, track("collection-b")], 0);
    expect(f.queue.queue().map((row) => row.reference)).toEqual([
      track("collection-a").reference,
      radio.reference,
      track("collection-b").reference,
    ]);
    await f.queue.playQueueOccurrence(1);
    expect(f.queue.current()?.radio?.uuid).toBe(station.uuid);
    await f.queue.playQueueOccurrence(2);
    expect(f.queue.current()?.reference).toBe(track("collection-b").reference);
    dispose();
  });
});

it("does not promote or replace music when a mixed addition exceeds occurrence limits", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      vi.mocked(f.nativeQueue).mockReturnValue([{ ...track("a"), index: 4095 }]);
      const before = f.queue.queue();
      expect(() =>
        f.queue.deferAppend([
          { ...track("radio"), reference: `radio:@phemios/local/${station.uuid}`, radio: station },
        ]),
      ).toThrow(/volumineuse/);
      expect(f.queue.activeMixedQueue()).toBe(false);
      expect(f.queue.queue()).toEqual(before);
      expect(f.start).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it.each(["radio footer", "suspended queue"] as const)(
  "checks the originating account when resuming from the %s",
  async (entry) => {
    await createRoot(async (dispose) => {
      try {
        const [source, setSource] = createSignal<SourceId>("local");
        const [blocked, setBlocked] = createSignal(false);
        const owners: Record<SourceId, AccountSession> = {
          local: {
            server: "https://local.example",
            account: { id: "local", username: "local", role: "user" },
          },
          server: {
            server: "https://server.example",
            account: { id: "server", username: "server", role: "admin" },
          },
        };
        const check = vi.fn(
          async (_media: ExternalParentalMedia, origin?: SourceId, owner?: AccountSession) => {
            if (blocked() && origin === "local" && owner === owners.local)
              throw Error("Radio refused for local account");
            return undefined;
          },
        );
        const f = fixture({
          source,
          radio: (queue) => {
            let playing = () => {};
            const guard = createParentalMedia({
              access: { check },
              source,
              session: (origin) => owners[origin],
              request: vi.fn(),
              stop: () => radio.stop(),
              error: () => {},
            });
            const radio = createRadioPlayback(
              async () => ({
                stationuuid: station.uuid,
                url: "https://radio.example.org/live.mp3",
              }),
              async () => {},
              () => ({
                playedMs: () => 0,
                source: () => {},
                volume: () => {},
                play: async () => playing(),
                release: () => {},
                callbacks: (onPlaying) => {
                  playing = onPlaying;
                },
              }),
              undefined,
              {
                capture: (origin) => {
                  if (origin === undefined) queue().beforeRadioStart();
                  return guard.capture(origin);
                },
              },
            );
            return radio;
          },
        });
        await settle();
        await f.queue.appendRadio(station);
        await f.queue.playQueueOccurrence(2);
        expect(f.radio.status()).toBe("playing");
        expect(f.queue.radioQueueActive()).toBe(true);
        f.radio.pause();
        if (entry === "suspended queue") f.queue.suspendMixedQueue();
        setSource("server");
        setBlocked(true);
        if (entry === "radio footer") await f.radio.resume();
        else await f.queue.action("resume");
        expect(check.mock.calls.map(([, origin, owner]) => [origin, owner])).toEqual([
          ["local", owners.local],
          ["local", owners.local],
        ]);
        expect(f.radio.status()).toBe("error");
        expect(f.queue.current()?.radio).toEqual(station);
        setBlocked(false);
        await f.radio.resume();
        expect(check).toHaveBeenLastCalledWith({ kind: "radio" }, "local", owners.local);
        expect(f.radio.status()).toBe("playing");
        expect(f.queue.radioQueueActive()).toBe(true);
      } finally {
        dispose();
      }
    });
  },
);

it("retains the current occurrence when its removal successor cannot start", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      await f.queue.appendRadio(station);
      f.start.mockRejectedValueOnce(new Error("Start refused"));
      expect(await f.queue.removeOccurrence(0)).toBe(false);
      expect(f.queue.current()?.title).toBe("a");
      expect(f.queue.queue().map((row) => row.title)).toEqual(["a", "b", station.name]);
      expect(f.queue.state().status).toBe("playing");
      expect(f.queue.error()).toContain("Start refused");
    } finally {
      dispose();
    }
  });
});

it("prepares the previous song silently and releases a paused queued radio", async () => {
  await createRoot(async (dispose) => {
    try {
      const f = fixture();
      await settle();
      await f.queue.appendRadio(station);
      await f.queue.playQueueOccurrence(2);
      f.radio.pause();
      await f.queue.action("previous");
      expect(f.queue.current()?.title).toBe("b");
      expect(f.queue.state().status).toBe("idle");
      expect(f.radio.status()).toBe("idle");
      expect(f.start).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

const bonusAlbum: Album = {
  reference: "release:@phemios/local/bonus",
  title: "Bonus edition",
  artist: null,
  year: null,
  tags: [],
  compilation: false,
};
const bonusVideos: AlbumVideoList = {
  compact: true,
  stream: true,
  items: [
    { id: "0000000000000001", name: "01 Live.mp4", bytes: 20, duration_ms: 9_000 },
    { id: "0000000000000002", name: "02 Studio.mp4", bytes: 30, duration_ms: 10_000 },
  ],
};
function videoFixture() {
  const f = fixture({ video: () => video });
  const video = createAlbumVideoPlayback({
    session: f.owner,
    policy: () => "open",
    prepare: async () => 0.5,
    observe: () => {},
    unmutedVolume: () => 0.5,
    rememberVolume: () => {},
    open: async () => ({ url: "video:test", release: () => {} }),
  });
  return { ...f, video };
}

it("appends only the explicitly chosen excluded clip, retaining album numbering and repeated occurrences without playback", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, native, video, start } = videoFixture();
      const before = native();
      const list = { ...bonusVideos, excluded: bonusVideos.items.map((row) => row.id) };
      expect(await queue.appendAlbumVideo(bonusAlbum, list, 1, 1)).toBe(1);
      expect(await queue.appendAlbumVideo(bonusAlbum, list, 1, 1)).toBe(1);
      expect(queue.queue().map((row) => row.title)).toEqual(["a", "b", "Studio", "Studio"]);
      const clips = queue.queue().filter((row) => row.video);
      expect(clips.map(({ number, albumTotal }) => [number, albumTotal])).toEqual([
        [3, 3],
        [3, 3],
      ]);
      expect(new Set(clips.map((row) => row.index)).size).toBe(2);
      expect(start).not.toHaveBeenCalled();
      expect(video.current()).toBeUndefined();
      expect(native()).toBe(before);
    } finally {
      dispose();
    }
  });
});
it("can prepare a single clip in an empty queue without starting it", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, nativeQueue, video, start, setNative } = videoFixture();
      vi.mocked(nativeQueue).mockReturnValue([]);
      setNative({ ...idlePlayback });
      expect(await queue.appendAlbumVideo(bonusAlbum, bonusVideos, 0, 1)).toBe(1);
      expect(queue.queue().map((row) => row.title)).toEqual(["Live"]);
      expect(queue.state().status).toBe("idle");
      expect(start).not.toHaveBeenCalled();
      expect(video.current()).toBeUndefined();
    } finally {
      dispose();
    }
  });
});
it.each(["source", "cd", "hqplayer", "busy", "appending", "auditor", "unavailable", "missing"])(
  "refuses an individual clip when %s admission fails without editing the queue",
  async (reason) => {
    await createRoot(async (dispose) => {
      try {
        const { queue, music, owner, setOwner, start, video } = videoFixture();
        const before = queue.queue();
        if (reason === "cd") music.isCd = () => true;
        if (reason === "hqplayer") music.device = () => "@hqplayer";
        if (reason === "busy") music.busy = () => true;
        if (reason === "appending") music.appending = () => true;
        if (reason === "unavailable") music.canStart = () => false;
        if (reason === "auditor")
          setOwner({ ...owner(), account: { ...owner().account, role: "auditor" } });
        const album =
          reason === "source"
            ? { ...bonusAlbum, reference: "release:@phemios/server/bonus" }
            : bonusAlbum;
        expect(
          await queue.appendAlbumVideo(album, bonusVideos, reason === "missing" ? 2 : 0, 1),
        ).toBe(0);
        expect(queue.queue()).toEqual(before);
        expect(queue.error()).not.toBe("");
        expect(start).not.toHaveBeenCalled();
        expect(video.current()).toBeUndefined();
      } finally {
        dispose();
      }
    });
  },
);

it("queues album clips before EOF, respects reorder and removal, and resumes a stopped clip at its own position", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, native, setNative, video, start } = videoFixture();
      await queue.appendAlbumVideos(bonusAlbum, bonusVideos, 10, false);
      expect(queue.queue().map((row) => row.title)).toEqual(["a", "b", "Live", "Studio"]);
      expect(start).not.toHaveBeenCalled();
      expect(video.current()).toBeUndefined();
      await queue.action("queue", { queue_id: queue.state().queue_id, order: [0, 1, 3, 2] });
      expect(start).not.toHaveBeenCalled();
      setNative({ ...native(), status: "ended", index: 1, reference: track("b").reference });
      await settle();
      expect(queue.current()?.video?.item.name).toBe("02 Studio.mp4");
      expect(video.title()).toBe("Studio");
      expect(video.current()).toMatchObject({ firstNumber: 4, albumTotal: 4 });
      await queue.removeOccurrence(2);
      expect(queue.queue().map((row) => row.title)).toEqual(["a", "b", "Studio"]);
      const held = video.current()!;
      video.updateTime(held, { currentTime: 4, duration: 10 } as HTMLVideoElement);
      video.observe(held, "playing");
      expect(queue.state().position_ms).toBe(4_000);
      expect(await queue.action("stop")).toBe(true);
      expect(video.current()).toBeUndefined();
      expect(queue.state().status).toBe("idle");
      expect(queue.state().position_ms).toBe(4_000);
      await queue.togglePlayback();
      expect(video.current()?.positionMs).toBe(4_000);
    } finally {
      dispose();
    }
  });
});

it("omits an excluded clip without changing the album numbers of the remaining clips", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue } = videoFixture();
      const items = bonusVideos.items.map((item, i) => ({
        ...item,
        selection_key: String(10 + i).padStart(16, "0"),
      }));
      await queue.appendAlbumVideos(
        { ...bonusAlbum, trackCount: 1 },
        { ...bonusVideos, items, excluded: [items[0]!.selection_key] },
        10,
        false,
      );
      const clips = queue.queue().filter((row) => row.video);
      expect(clips).toHaveLength(1);
      expect(clips[0]).toMatchObject({ title: "Studio", number: 3, albumTotal: 3 });
    } finally {
      dispose();
    }
  });
});

it("never repeats a film whose chapters are the album's tracks, but still plays it when chosen", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue } = videoFixture();
      const items = [bonusVideos.items[0]!, { ...bonusVideos.items[1]!, listed_as_tracks: true }];
      const list = { ...bonusVideos, items };
      await queue.appendAlbumVideos({ ...bonusAlbum, trackCount: 1 }, list, 10, false);
      const clips = queue.queue().filter((row) => row.video);
      expect(clips.map((row) => [row.title, row.number, row.albumTotal])).toEqual([["Live", 2, 2]]);
      expect(albumVideoQueueRows(bonusAlbum, list, 1, "Artist", true)).toHaveLength(2);
    } finally {
      dispose();
    }
  });
});

it("attaches the current album's videos before another occurrence of the same edition", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, start, nativeQueue } = videoFixture();
      vi.mocked(nativeQueue).mockReturnValue(
        ["a", "b"].map((title, index) => ({
          ...track(title),
          index,
          album: bonusAlbum,
          albumTotal: 2,
        })),
      );
      await queue.deferAppend([
        { ...track("a"), album: bonusAlbum, albumTotal: 4 },
        ...albumVideoQueueRows(bonusAlbum, bonusVideos, 2, "Artist"),
      ]);
      await queue.appendAlbumVideos(bonusAlbum, bonusVideos, 10, false);
      await queue.appendAlbumVideos(bonusAlbum, bonusVideos, 10, false);
      expect(queue.queue().map((row) => row.title)).toEqual([
        "a",
        "b",
        "Live",
        "Studio",
        "a",
        "Live",
        "Studio",
      ]);
      expect(start).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("keeps the native audio run when every bonus is excluded", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, video, start } = videoFixture();
      await queue.appendAlbumVideos(
        bonusAlbum,
        { ...bonusVideos, excluded: bonusVideos.items.map((item) => item.id) },
        10,
        false,
      );
      expect(queue.queue().map((row) => row.title)).toEqual(["a", "b"]);
      expect(queue.activeMixedQueue()).toBe(false);
      expect(video.current()).toBeUndefined();
      expect(start).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});

it("retains the confirmed album EOF while loading clips and follows the edited queue after a video", async () => {
  await createRoot(async (dispose) => {
    try {
      const { queue, native, setNative, video, start } = videoFixture();
      setNative({ ...native(), status: "ended", index: 1, reference: track("b").reference });
      await queue.appendAlbumVideos(bonusAlbum, bonusVideos, 10, true);
      await settle();
      expect(video.title()).toBe("Live");
      queue.deferAppend([track("c")]);
      video.observe(video.current()!, "ended");
      await settle();
      expect(video.title()).toBe("Studio");
      video.observe(video.current()!, "ended");
      await settle();
      expect(start).toHaveBeenCalledWith([expect.objectContaining({ title: "c" })], 0);
      expect(queue.current()?.title).toBe("c");
    } finally {
      dispose();
    }
  });
});

it("keeps the current history card during a native seek inside a mixed music and radio queue", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    await f.queue.appendRadio(station);
    const item = f.queue.current();
    expect(item?.reference).toBe(track("a").reference);
    const session = {
      server: "https://example.org",
      account: { id: "one", username: "one", role: "user" },
    };
    const history = () =>
      currentHistoryListen({
        item: f.queue.current(),
        owner: session,
        session,
        status: f.queue.visualState().status,
      });
    f.setSeeking(true);
    f.setNative((s) => ({ ...s, status: "connecting", position_ms: 30000 }));
    expect(history()).toBe(item);
    expect(f.queue.state().status).toBe("connecting");
    expect(f.queue.seekPosition()).toBe(30000);
    f.setNative((s) => ({ ...s, status: "playing", seek_id: 1 }));
    f.setSeeking(false);
    expect(history()).toBe(item);
    f.setNative((s) => ({ ...s, status: "error" }));
    expect(history()).toBeUndefined();
    dispose();
  });
});
