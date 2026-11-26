import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createPodcastPlayback, browserPodcastMedia, type PodcastMedia } from "./playback";
import { feed } from "./test-fixtures";
afterEach(() => vi.useRealTimers());
function fixture() {
  let change!: (status: "playing" | "connecting" | "ended" | "error") => void,
    time!: (p: number, d: number, seeked?: boolean) => void;
  const media: PodcastMedia = {
    source: vi.fn(),
    play: vi.fn(async () => {
      change("playing");
    }),
    pause: vi.fn(),
    release: vi.fn(),
    volume: vi.fn(),
    seek: vi.fn(),
    callbacks: (c, t) => {
      change = c;
      time = t;
    },
  };
  return {
    media,
    change: (s: Parameters<typeof change>[0]) => change(s),
    time: (p: number, d: number, seeked?: boolean) => time(p, d, seeked),
  };
}
it("pauses and resumes the same finite episode, seeks, mutes and keeps catalogue history separate", async () => {
  await createRoot(async (dispose) => {
    const f = fixture(),
      before = vi.fn(async () => {}),
      create = vi.fn(() => f.media),
      player = createPodcastPlayback(before, create);
    await player.start(feed, feed.episodes[0]!);
    expect(player.status()).toBe("playing");
    expect(before).toHaveBeenCalledOnce();
    f.time(40, 90);
    player.pause();
    expect(player.position()).toBe(40);
    expect(f.media.release).not.toHaveBeenCalled();
    f.change("connecting");
    expect(player.status()).toBe("paused");
    await player.resume();
    expect(before).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledOnce();
    expect(f.media.source).toHaveBeenCalledOnce();
    player.seek(50);
    expect(f.media.seek).toHaveBeenCalledWith(50);
    player.seek(100);
    expect(f.media.seek).toHaveBeenCalledOnce();
    player.changeVolume(0.7);
    player.mute();
    expect(player.volume()).toBe(0);
    player.mute();
    expect(player.volume()).toBe(0.7);
    player.stop();
    expect(player.episode()).toBeUndefined();
    expect(f.media.release).toHaveBeenCalledOnce();
    dispose();
  });
});
it("ignores a late start after Stop and releases interrupted or stalled audio", async () => {
  vi.useFakeTimers();
  await createRoot(async (dispose) => {
    let finish!: () => void;
    const f = fixture(),
      create = vi.fn(() => f.media),
      before = vi.fn(
        () =>
          new Promise<void>((r) => {
            finish = r;
          }),
      ),
      player = createPodcastPlayback(before, create);
    const pending = player.start(feed, feed.episodes[0]!);
    player.stop();
    finish();
    await pending;
    expect(create).not.toHaveBeenCalled();
    before.mockResolvedValue(undefined);
    await player.start(feed, feed.episodes[0]!);
    f.change("connecting");
    await vi.advanceTimersByTimeAsync(20000);
    expect(player.status()).toBe("error");
    expect(player.error()).not.toBe("");
    expect(f.media.release).toHaveBeenCalledOnce();
    dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("marks listened episodes from actual played ranges, never from a seek or a stale media callback", async () => {
  await createRoot(async (dispose) => {
    const first = fixture(),
      second = fixture(),
      complete = vi.fn();
    let ranges: [number, number][] = [[88, 90]];
    first.media.played = () => ranges;
    second.media.played = () => [[0, 89]];
    const create = vi.fn().mockReturnValueOnce(first.media).mockReturnValueOnce(second.media);
    const player = createPodcastPlayback(async () => {}, create, complete);
    await player.start(feed, feed.episodes[0]!);
    first.time(90, 90);
    first.change("ended");
    expect(complete).not.toHaveBeenCalled();
    ranges = [
      [0, 45],
      [30, 82],
    ];
    first.time(82, 90);
    expect(complete).toHaveBeenCalledExactlyOnceWith(feed.url, feed.episodes[0]!.id);
    first.change("ended");
    expect(complete).toHaveBeenCalledOnce();
    await player.start(feed, feed.episodes[0]!);
    first.time(90, 90);
    first.change("ended");
    expect(complete).toHaveBeenCalledOnce();
    second.time(89, 90);
    expect(complete).toHaveBeenCalledTimes(2);
    dispose();
  });
});

it("applies the idle safety mute before starting an episode and keeps volume between episodes", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      () => {},
      () => 0,
    );
    await player.start(feed, feed.episodes[0]!);
    expect(f.media.volume).toHaveBeenCalledWith(0);
    expect(vi.mocked(f.media.volume).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(f.media.play).mock.invocationCallOrder[0]!,
    );
    player.changeVolume(0.3);
    await player.start(feed, feed.episodes[0]!);
    expect(f.media.volume).toHaveBeenLastCalledWith(0.3);
    dispose();
  });
});

it("retains a paused episode when its pending play rejects after an explicit pause", async () => {
  await createRoot(async (dispose) => {
    let reject!: (error: Error) => void;
    const f = fixture();
    vi.mocked(f.media.play).mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
    );
    const pending = player.start(feed, feed.episodes[0]!);
    await Promise.resolve();
    player.pause();
    reject(new DOMException("Interrupted by pause", "AbortError"));
    await pending;
    expect(player.status()).toBe("paused");
    expect(player.error()).toBe("");
    expect(f.media.release).not.toHaveBeenCalled();
    await player.resume();
    expect(player.status()).toBe("playing");
    expect(f.media.source).toHaveBeenCalledOnce();
    dispose();
  });
});
it("ignores an older resume rejection after a newer resume succeeds on the same episode", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
    );
    await player.start(feed, feed.episodes[0]!);
    player.pause();
    let reject!: (error: Error) => void;
    vi.mocked(f.media.play).mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    const older = player.resume();
    await vi.waitFor(() => expect(reject).toBeTypeOf("function"));
    player.pause();
    await player.resume();
    reject(new DOMException("Interrupted previous request", "AbortError"));
    await older;
    expect(player.status()).toBe("playing");
    expect(player.error()).toBe("");
    expect(f.media.release).not.toHaveBeenCalled();
    dispose();
  });
});

it("ignores played evidence from a replaced private podcast owner", async () => {
  await createRoot(async (dispose) => {
    let active = true;
    const f = fixture(),
      completed = vi.fn();
    f.media.played = () => [[0, 89]];
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      completed,
      undefined,
      () => () => active,
    );
    await player.start(feed, feed.episodes[0]!);
    active = false;
    f.time(89, 90);
    f.change("ended");
    expect(completed).not.toHaveBeenCalled();
    dispose();
  });
});

it("authorizes each podcast start and resume, preserving the refusal reason without playing", async () => {
  await createRoot(async (dispose) => {
    const f = fixture(),
      authorize = vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(Error("Listening time reached"));
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      () => {},
      undefined,
      () => () => true,
      authorize,
    );
    try {
      await player.start(feed, feed.episodes[0]!);
      expect(f.media.play).toHaveBeenCalledOnce();
      expect(authorize).toHaveBeenCalledWith({ kind: "podcast", feed: feed.url });
      player.pause();
      await player.resume();
      expect(authorize).toHaveBeenCalledTimes(2);
      expect(f.media.play).toHaveBeenCalledOnce();
      expect(player.status()).toBe("error");
      expect(player.error()).toBe("Listening time reached");
    } finally {
      dispose();
    }
  });
});
it("does not resume a retained podcast after owner replacement or a late cancelled authorization", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    let current = true;
    const authorize = vi.fn().mockResolvedValueOnce(undefined);
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      () => {},
      undefined,
      () => () => current,
      authorize,
    );
    try {
      await player.start(feed, feed.episodes[0]!);
      player.pause();
      let finish!: () => void;
      authorize.mockImplementationOnce(
        () =>
          new Promise<void>((done) => {
            finish = done;
          }),
      );
      const pending = player.resume();
      player.pause();
      finish();
      await pending;
      expect(f.media.play).toHaveBeenCalledOnce();
      expect(player.status()).toBe("paused");
      current = false;
      await player.resume();
      expect(authorize).toHaveBeenCalledTimes(2);
      expect(f.media.play).toHaveBeenCalledOnce();
      expect(player.status()).toBe("idle");
    } finally {
      dispose();
    }
  });
});

it("restores shared volume without writing it back, then remembers user volume and mute", async () => {
  await createRoot(async (dispose) => {
    const remember = vi.fn(),
      f = fixture();
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      () => {},
      () => 0.27,
      undefined,
      undefined,
      remember,
    );
    await player.start(feed, feed.episodes[0]!);
    expect(player.volume()).toBe(0.27);
    expect(remember).not.toHaveBeenCalled();
    player.changeVolume(0.31);
    expect(remember).toHaveBeenLastCalledWith(0.31);
    player.mute();
    expect(remember).toHaveBeenLastCalledWith(0);
    dispose();
  });
});

it.each(["resolve", "reject"] as const)(
  "honors Pause during deferred source shutdown even when preparation later %s",
  async (reply) => {
    await createRoot(async (dispose) => {
      let finish!: () => void, fail!: (error: Error) => void;
      const f = fixture(),
        create = vi.fn(() => f.media),
        before = vi.fn(
          () =>
            new Promise<void>((resolve, reject) => {
              finish = resolve;
              fail = reject;
            }),
        ),
        player = createPodcastPlayback(before, create);
      try {
        const pending = player.start(feed, feed.episodes[0]!);
        expect(player.status()).toBe("connecting");
        player.pause();
        expect(player.status()).toBe("paused");
        if (reply === "resolve") finish();
        else fail(Error("Retired preparation failure"));
        await pending;
        expect(create).not.toHaveBeenCalled();
        expect(player.status()).toBe("paused");
        expect(player.error()).toBe("");
        before.mockResolvedValue(undefined);
        await player.resume();
        expect(create).toHaveBeenCalledOnce();
        expect(player.status()).toBe("playing");
      } finally {
        dispose();
      }
    });
  },
);

it.each(["resolve", "reject"] as const)(
  "keeps the newer playback when paused preparation settles after Resume: %s",
  async (reply) => {
    await createRoot(async (dispose) => {
      let finish!: () => void, fail!: (error: Error) => void;
      const f = fixture(),
        create = vi.fn(() => f.media),
        before = vi
          .fn<() => Promise<void>>()
          .mockImplementationOnce(
            () =>
              new Promise<void>((resolve, reject) => {
                finish = resolve;
                fail = reject;
              }),
          )
          .mockResolvedValue(undefined),
        player = createPodcastPlayback(before, create);
      try {
        const old = player.start(feed, feed.episodes[0]!);
        player.pause();
        await player.resume();
        expect(player.status()).toBe("playing");
        expect(create).toHaveBeenCalledOnce();
        if (reply === "resolve") finish();
        else fail(Error("Old preparation failure"));
        await old;
        expect(player.status()).toBe("playing");
        expect(player.error()).toBe("");
        expect(create).toHaveBeenCalledOnce();
        expect(f.media.release).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    });
  },
);

it("reports seek buffering through the existing media state and clears retired seek callbacks", () => {
  const audios: TestAudio[] = [];
  class TestAudio {
    preload = "";
    src = "";
    volume = 1;
    muted = false;
    currentTime = 0;
    duration = 100;
    paused = false;
    seeking = false;
    ended = false;
    readyState = 4;
    played = { length: 0, start: () => 0, end: () => 0 };
    onplaying: (() => void) | null = null;
    onpause: (() => void) | null = null;
    onwaiting: (() => void) | null = null;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeupdate: (() => void) | null = null;
    onloadedmetadata: (() => void) | null = null;
    onseeking: (() => void) | null = null;
    onseeked: (() => void) | null = null;
    constructor() {
      audios.push(this);
    }
    play() {
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
    removeAttribute() {}
    load() {}
  }
  vi.stubGlobal("Audio", TestAudio);
  try {
    const media = browserPodcastMedia(),
      states: string[] = [],
      position = vi.fn(),
      audio = audios[0]!;
    media.callbacks((status) => states.push(status), position);
    media.volume(0);
    expect(audio.muted).toBe(true);
    media.volume(0.7);
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBe(0.7);
    audio.onplaying?.();
    audio.seeking = true;
    audio.onseeking?.();
    audio.ontimeupdate?.();
    expect(position).not.toHaveBeenCalled();
    audio.seeking = false;
    audio.currentTime = 64;
    audio.onseeked?.();
    expect(position).toHaveBeenCalledWith(64, 100, true);
    expect(states).toEqual(["playing", "connecting", "playing"]);
    audio.paused = true;
    audio.onpause?.();
    expect(states.at(-1)).toBe("paused");
    audio.onseeking?.();
    audio.onseeked?.();
    expect(states.at(-1)).toBe("connecting");
    media.release();
    expect(audio.onseeking).toBeNull();
    expect(audio.onseeked).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("re-pauses an unexpected playing callback while explicit finite playback is paused", async () => {
  await createRoot(async (dispose) => {
    const f = fixture(),
      player = createPodcastPlayback(
        async () => {},
        () => f.media,
      );
    await player.start(feed, feed.episodes[0]!);
    player.pause();
    vi.mocked(f.media.pause).mockClear();
    f.change("playing");
    expect(player.status()).toBe("paused");
    expect(f.media.pause).toHaveBeenCalledOnce();
    dispose();
  });
});

it.each(["seek", "pause-resume"])(
  "retires the sleep envelope after an explicit podcast %s",
  async (action) => {
    await createRoot(async (dispose) => {
      const f = fixture(),
        player = createPodcastPlayback(
          async () => {},
          () => f.media,
        );
      try {
        await player.start(feed, feed.episodes[0]!);
        f.time(10, 90);
        player.changeVolume(0.8);
        const before = player.sleepIdentity();
        player.sleepGain(0.25);
        if (action === "seek") player.seek(20);
        else {
          player.pause();
          await player.resume();
        }
        expect(player.sleepIdentity()).not.toBe(before);
        expect(f.media.volume).toHaveBeenLastCalledWith(0.8);
        expect(player.volume()).toBe(0.8);
        expect(player.status()).toBe("playing");
      } finally {
        dispose();
      }
    });
  },
);

it("restores the saved episode position after replacement and a new application controller", async () => {
  let retained: import("./resume").PodcastResume | undefined;
  const capture = () => ({
    read: () => retained,
    write: async (value: import("./resume").PodcastResume) => {
      retained = value;
    },
  });
  for (const [initial, final] of [
    [0, 41],
    [41, 52],
  ]) {
    await createRoot(async (dispose) => {
      const f = fixture();
      const player = createPodcastPlayback(
        async () => {},
        () => f.media,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        capture,
      );
      await player.start(feed, feed.episodes[0]!);
      expect(player.position()).toBe(initial);
      if (initial) {
        expect(f.media.seek).toHaveBeenCalledWith(initial);
        f.time(initial, 90, true);
      }
      f.time(final!, 90);
      player.stop();
      await player.flush();
      expect(retained?.position).toBe(final);
      dispose();
    });
  }
});

it("checkpoints the media clock at pause rather than the preceding UI timeupdate", async () => {
  await createRoot(async (dispose) => {
    const f = fixture(),
      write = vi.fn(async () => true);
    f.media.clock = () => [41.25, 90];
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => ({ read: () => undefined, write }),
    );
    await player.start(feed, feed.episodes[0]!);
    f.time(40, 90);
    player.pause();
    await player.flush();
    expect(write).toHaveBeenLastCalledWith(
      expect.objectContaining({ position: 41.25, duration: 90 }),
    );
    dispose();
  });
});

it.each([
  [0, 50],
  [70, 20],
])(
  "retains an explicit seek from %s to %s despite a delayed media clock",
  async (previous, requested) => {
    await createRoot(async (dispose) => {
      const f = fixture(),
        write = vi.fn(async () => true);
      f.media.clock = () => [previous, 90];
      const player = createPodcastPlayback(
        async () => {},
        () => f.media,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        () => ({ read: () => undefined, write }),
      );
      await player.start(feed, feed.episodes[0]!);
      f.time(previous, 90);
      player.seek(requested);
      f.time(previous, 90);
      player.pause();
      await player.flush();
      expect(write).toHaveBeenLastCalledWith(expect.objectContaining({ position: requested }));
      dispose();
    });
  },
);

it("never creates an episode media request refused by parental authorization", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    const create = vi.fn(() => f.media);
    const player = createPodcastPlayback(
      async () => {},
      create,
      undefined,
      undefined,
      undefined,
      async () => {
        throw Error("Blocked");
      },
    );
    try {
      await player.start(feed, feed.episodes[0]!);
      expect(create).not.toHaveBeenCalled();
      expect(f.media.source).not.toHaveBeenCalled();
      expect(player.error()).toBe("Blocked");
    } finally {
      dispose();
    }
  });
});

it("exposes only the active episode sample tap and clears stale samples while paused/stopped", async () => {
  await createRoot(async (dispose) => {
    const f = fixture();
    f.media.sample = vi.fn((target) => {
      target.fill(0.6);
      return true;
    });
    const player = createPodcastPlayback(
      async () => {},
      () => f.media,
    );
    const samples = new Float32Array(8);
    await player.start(feed, feed.episodes[0]!);
    expect(player.sample(samples)).toBe(true);
    expect(samples[0]).toBeCloseTo(0.6);
    player.pause();
    expect(player.sample(samples)).toBe(false);
    expect(samples[0]).toBe(0);
    await player.resume();
    expect(player.sample(samples)).toBe(true);
    player.stop();
    expect(player.sample(samples)).toBe(false);
    expect(samples[0]).toBe(0);
    dispose();
  });
});
