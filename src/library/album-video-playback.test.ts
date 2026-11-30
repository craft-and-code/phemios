import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import * as frames from "./video-frame";
import type { AlbumVideoList } from "./album-video";
import { createAlbumVideoPlayback } from "./album-video-playback";
import type { AccountSession } from "./server";

const session: AccountSession = {
  server: "",
  account: { id: "local", username: "local", role: "admin" },
};
const album = {
  reference: "release:album",
  artist: "artist:band",
  title: "Album",
  year: null,
  tags: [],
  compilation: false,
};
const list: AlbumVideoList = {
  stream: true,
  compact: false,
  items: [
    { id: "first", name: "01 First.mp4", bytes: 5, duration_ms: 4000 },
    { id: "second", name: "02 Second.m4v", bytes: 5, duration_ms: 6000 },
  ],
};
function fixture(
  prepare = vi.fn(async () => 0),
  beforeResume?: (current: () => boolean) => Promise<void>,
) {
  const release = vi.fn();
  const open = vi.fn(async (): Promise<{ url: string; release: () => void }> => ({
    url: "video:ready",
    release,
  }));
  const observe = vi.fn();
  const rememberVolume = vi.fn();
  const [policy, setPolicy] = createSignal("default");
  const [owner, setOwner] = createSignal<AccountSession | undefined>(session);
  const { controller, dispose } = createRoot((dispose) => ({
    dispose,
    controller: createAlbumVideoPlayback({
      session: owner,
      policy,
      prepare,
      ...(beforeResume ? { beforeResume } : {}),
      observe,
      open,
      rememberVolume,
      unmutedVolume: () => 0.7,
    }),
  }));
  const start = (follow: boolean) =>
    controller.start({ album, owner: session, list, index: 0, follow });
  return {
    controller,
    dispose,
    prepare,
    release,
    open,
    observe,
    rememberVolume,
    start,
    setPolicy,
    setOwner,
  };
}

describe("album video playback", () => {
  it("opens once after the audio handoff and starts at the inherited volume", async () => {
    let handoff!: (value: number) => void;
    const state = fixture(
      vi.fn(
        () =>
          new Promise<number>((resolve) => {
            handoff = resolve;
          }),
      ),
    );
    try {
      state.start(false);
      expect(state.controller.launch()).toBe(1);
      expect(state.open).not.toHaveBeenCalled();
      handoff(0);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const node = { volume: 1, muted: false, play: vi.fn(async () => {}), pause: vi.fn() };
      state.controller.attach(state.controller.current()!, node as unknown as HTMLVideoElement);
      await vi.waitFor(() => expect(node.play).toHaveBeenCalledOnce());
      expect(node.volume).toBe(0);
      state.controller.mute();
      expect(node.volume).toBe(0.7);
      expect(state.rememberVolume).toHaveBeenLastCalledWith(0.7);
      state.controller.stop();
      expect(node.pause).toHaveBeenCalledOnce();
      expect(state.release).toHaveBeenCalledOnce();
    } finally {
      state.dispose();
    }
  });

  it("keeps manual selection at the end and continues the ordered videos after an album", async () => {
    const state = fixture();
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const manual = state.controller.current()!;
      state.controller.observe(manual, "playing");
      state.controller.observe(manual, "ended");
      expect(state.controller.current()).toBe(manual);
      expect(state.controller.title()).toBe("First");
      state.start(true);
      const automatic = state.controller.current()!;
      state.controller.observe(automatic, "ended");
      const next = state.controller.current()!;
      expect(state.controller.title()).toBe("Second");
      expect(state.controller.launch()).toBe(2);
      expect(state.observe).toHaveBeenCalledWith(automatic, "ended");
      state.controller.observe(automatic, "playing");
      expect(state.observe).not.toHaveBeenCalledWith(automatic, "playing");
      state.controller.observe(next, "ended");
      expect(state.controller.status()).toBe("ended");
      expect(state.controller.current()).toBe(next);
    } finally {
      state.dispose();
    }
  });

  it("releases a responding stream when the policy changes and retires it on logout", async () => {
    const state = fixture();
    let grant!: (value: { url: string; release: () => void }) => void;
    state.open.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          grant = resolve;
        }),
    );
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.open).toHaveBeenCalledOnce());
      state.setPolicy("changed");
      grant({ url: "video:expired", release: state.release });
      await vi.waitFor(() => expect(state.release).toHaveBeenCalledOnce());
      expect(state.controller.current()).toBeUndefined();
      expect(state.controller.source()).toBeUndefined();
      state.start(true);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      state.setOwner(undefined);
      expect(state.controller.current()).toBeUndefined();
      expect(state.release).toHaveBeenCalledTimes(2);
    } finally {
      state.dispose();
    }
  });
  it("retires the direct stream and tries GStreamer once after a decoder error", async () => {
    const state = fixture();
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const first = state.controller.current()!;
      state.controller.fail(first, 4);
      await vi.waitFor(() => expect(state.open).toHaveBeenCalledTimes(2));
      expect(state.prepare).toHaveBeenCalledOnce();
      expect(state.open).toHaveBeenLastCalledWith(
        album.reference,
        session,
        list,
        list.items[0],
        expect.any(Function),
        expect.any(Function),
        expect.objectContaining({ compatible: true }),
      );
      expect(state.release).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      state.controller.fail(first, 3);
      expect(state.controller.status()).toBe("error");
      expect(state.open).toHaveBeenCalledTimes(2);
    } finally {
      state.dispose();
    }
  });
  it("keeps an early footer seek instead of restoring the old bookmark at metadata", async () => {
    const state = fixture();
    try {
      state.controller.start({
        album,
        owner: session,
        list,
        index: 0,
        follow: false,
        positionMs: 2000,
      });
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const held = state.controller.current()!;
      const node = {
        duration: NaN,
        currentTime: 0,
        paused: true,
        readyState: 0,
        HAVE_METADATA: 1,
        HAVE_CURRENT_DATA: 2,
        pause: vi.fn(),
        play: vi.fn(async () => {}),
      };
      const media = node as unknown as HTMLVideoElement;
      state.controller.attach(held, media);
      await Promise.resolve();
      state.controller.seek(3);
      state.controller.updateTime(held, media);
      expect(state.controller.position()).toBe(3);
      node.duration = 4;
      node.readyState = 1;
      state.controller.updateTime(held, media);
      expect(node.currentTime).toBe(3);
      state.controller.loadedFrame(held, media);
      expect(node.play).toHaveBeenCalledOnce();
    } finally {
      state.dispose();
    }
  });
  it("tries the compatible decoder when resuming an unsupported video at a bookmark", async () => {
    const state = fixture();
    try {
      state.controller.start({
        album,
        owner: session,
        list,
        index: 0,
        follow: false,
        positionMs: 2000,
      });
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      state.controller.fail(state.controller.current()!, 4);
      expect(state.controller.compatible()).toBe(true);
    } finally {
      state.dispose();
    }
  });
  it("keeps the footer in Pause while the player waits for video data", async () => {
    const state = fixture();
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const node = {
        paused: true,
        volume: 1,
        play: vi.fn(async () => {
          node.paused = false;
        }),
        pause: vi.fn(() => {
          node.paused = true;
        }),
      };
      const held = state.controller.current()!;
      state.controller.attach(held, node as unknown as HTMLVideoElement);
      await vi.waitFor(() => expect(state.controller.transportPlaying()).toBe(true));
      state.controller.observe(held, "paused");
      expect(state.controller.transportPlaying()).toBe(true);
      state.controller.toggle();
      expect(node.pause).toHaveBeenCalledOnce();
      expect(state.controller.transportPlaying()).toBe(false);
    } finally {
      state.dispose();
    }
  });
  it("restarts at the completed seek, preserves Pause and ignores a retired decoder", async () => {
    const state = fixture();
    const node = {
      paused: true,
      currentTime: 0,
      duration: 30,
      seeking: false,
      volume: 1,
      readyState: 4,
      HAVE_CURRENT_DATA: 2,
      play: vi.fn(async () => {
        node.paused = false;
      }),
      pause: vi.fn(() => {
        node.paused = true;
      }),
    };
    const media = node as unknown as HTMLVideoElement;
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const held = state.controller.current()!;
      state.controller.attach(held, media);
      await vi.waitFor(() => expect(node.paused).toBe(false));
      state.controller.updateTime(held, media);
      state.controller.seek(8);
      state.controller.seek(19);
      node.seeking = true;
      state.controller.seeked(held, media);
      expect(node.paused).toBe(true);
      node.seeking = false;
      state.controller.seeked(held, media);
      expect(node.currentTime).toBe(19);
      expect(node.paused).toBe(false);
      state.controller.seek(3);
      state.controller.pause();
      state.controller.seeked(held, media);
      expect(node.paused).toBe(true);
      state.controller.seek(5);
      state.controller.seeked(held, media);
      expect(node.paused).toBe(true);
      state.controller.stop();
      state.controller.seeked(held, media);
      expect(node.play).toHaveBeenCalledTimes(2);
    } finally {
      state.dispose();
    }
  });
  it("keeps the pre-pause frame of a private stream until the next frame is presented", async () => {
    const state = fixture();
    const beforePause = {} as HTMLCanvasElement;
    const afterSeek = {} as HTMLCanvasElement;
    const capture = vi
      .spyOn(frames, "captureVideoFrame")
      .mockReturnValueOnce(beforePause)
      .mockReturnValueOnce(afterSeek);
    let presented: VideoFrameRequestCallback | undefined;
    const node = {
      paused: true,
      currentTime: 3,
      duration: 12,
      volume: 1,
      play: async () => {
        node.paused = false;
      },
      pause: () => {
        node.paused = true;
      },
      requestVideoFrameCallback: (callback: VideoFrameRequestCallback) => {
        presented = callback;
        return 1;
      },
      cancelVideoFrameCallback: () => {
        presented = undefined;
      },
    };
    const media = node as unknown as HTMLVideoElement;
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const held = state.controller.current()!;
      state.controller.attach(held, media);
      await vi.waitFor(() => expect(node.paused).toBe(false));
      state.controller.pause();
      state.controller.settlePause(held, media);
      expect(state.controller.pausedFrame()).toBe(beforePause);
      expect(capture).toHaveBeenCalledTimes(1);
      node.currentTime = 7;
      state.controller.seeked(held, media);
      expect(state.controller.pausedFrame()).toBe(afterSeek);
      state.controller.resume();
      state.controller.syncTransport(held, media);
      node.currentTime += 0.2;
      state.controller.updateTime(held, media);
      expect(state.controller.pausedFrame()).toBe(afterSeek);
      presented!(0, {} as VideoFrameCallbackMetadata);
      expect(state.controller.pausedFrame()).toBeUndefined();
    } finally {
      state.dispose();
      capture.mockRestore();
    }
  });
  it("releases the still after decoded playback advances even when WebKit withholds frame callbacks", async () => {
    const state = fixture();
    const picture = {} as HTMLCanvasElement;
    const capture = vi
      .spyOn(frames, "captureVideoFrame")
      .mockReturnValueOnce(picture)
      .mockReturnValue(undefined);
    const node = {
      paused: true,
      currentTime: 3,
      readyState: 4,
      HAVE_FUTURE_DATA: 3,
      volume: 1,
      play: async () => {
        node.paused = false;
      },
      pause: () => {
        node.paused = true;
      },
      requestVideoFrameCallback: vi.fn(() => 1),
      cancelVideoFrameCallback: vi.fn(),
    };
    const media = node as unknown as HTMLVideoElement;
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const held = state.controller.current()!;
      state.controller.attach(held, media);
      await vi.waitFor(() => expect(node.paused).toBe(false));
      state.controller.updateTime(held, media);
      state.controller.pause();
      expect(state.controller.pausedFrame()).toBe(picture);
      expect(capture).toHaveBeenLastCalledWith(media, picture);
      state.controller.resume();
      state.controller.syncTransport(held, media);
      node.currentTime += 0.3;
      state.controller.updateTime(held, media);
      expect(node.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
      expect(state.controller.pausedFrame()).toBeUndefined();
    } finally {
      state.dispose();
      capture.mockRestore();
    }
  });
  it("restores the footer pause cursor when WebKit reports an earlier media clock", async () => {
    const state = fixture();
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      const node = {
        paused: true,
        volume: 1,
        currentTime: 3.2,
        duration: 8,
        seeking: false,
        play: vi.fn(async () => {
          node.paused = false;
        }),
        pause: vi.fn(() => {
          node.paused = true;
          node.currentTime = 2.1;
        }),
      };
      const media = node as unknown as HTMLVideoElement;
      const held = state.controller.current()!;
      state.controller.attach(held, media);
      await vi.waitFor(() => expect(state.controller.transportPlaying()).toBe(true));
      state.controller.pause();
      state.controller.updateTime(held, media);
      expect(state.controller.position()).toBe(3.2);
      state.controller.settlePause(held, media);
      expect(node.currentTime).toBe(3.2);
    } finally {
      state.dispose();
    }
  });
});

it.each([
  ["phemios-video://localhost/private.mp4", true],
  ["blob:https://example.invalid/private", true],
  ["https://media.example.invalid/public.mp4", false],
])(
  "keeps %s on the inline decoder before playing while preserving public media routing",
  async (url, local) => {
    const state = fixture();
    state.open.mockResolvedValueOnce({ url, release: state.release });
    const attributes = new Map<string, string>();
    const observed: boolean[][] = [];
    const node = {
      volume: 0.5,
      muted: false,
      readyState: 2,
      HAVE_CURRENT_DATA: 2,
      disableRemotePlayback: false,
      webkitWirelessVideoPlaybackDisabled: false,
      setAttribute: vi.fn((name: string, value: string) => attributes.set(name, value)),
      play: vi.fn(async () => {
        observed.push([node.disableRemotePlayback, node.webkitWirelessVideoPlaybackDisabled]);
      }),
      pause: vi.fn(),
    };
    try {
      state.start(false);
      await vi.waitFor(() => expect(state.controller.source()).toBeDefined());
      state.controller.attach(state.controller.current()!, node as unknown as HTMLVideoElement);
      await vi.waitFor(() => expect(node.play).toHaveBeenCalledOnce());
      expect(observed).toEqual([[local, local]]);
      expect(attributes.has("disableremoteplayback")).toBe(local);
      expect(attributes.has("x-webkit-wirelessvideoplaybackdisabled")).toBe(local);
    } finally {
      state.dispose();
    }
  },
);

it("waits for the competing player before video resume and cancels it on Pause", async () => {
  let release!: () => void;
  const handoff = vi.fn(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const f = fixture(undefined, handoff);
  try {
    f.start(false);
    await vi.waitFor(() => expect(f.controller.source()).toBeDefined());
    const node = { volume: 1, muted: false, play: vi.fn(async () => {}), pause: vi.fn() };
    f.controller.attach(f.controller.current()!, node as unknown as HTMLVideoElement);
    await vi.waitFor(() => expect(handoff).toHaveBeenCalledOnce());
    expect(node.play).not.toHaveBeenCalled();
    f.controller.pause();
    release();
    await Promise.resolve();
    expect(node.play).not.toHaveBeenCalled();
    f.controller.resume();
    release();
    await vi.waitFor(() => expect(node.play).toHaveBeenCalledOnce());
  } finally {
    f.dispose();
  }
});

it.each(["preparation", "opening", "first-frame", "compatible-retry"] as const)(
  "Pause prevents late automatic video playback during %s and retains explicit Resume",
  async (phase) => {
    let finish!: (value: number) => void;
    const prepare = vi.fn(() =>
      phase === "preparation"
        ? new Promise<number>((done) => {
            finish = done;
          })
        : Promise.resolve(0.5),
    );
    const f = fixture(prepare);
    let open!: (value: { url: string; release: () => void }) => void;
    if (phase === "opening")
      f.open.mockImplementationOnce(
        () =>
          new Promise((done) => {
            open = done;
          }),
      );
    const node = {
      paused: true,
      currentTime: 0,
      volume: 1,
      readyState: 4,
      HAVE_CURRENT_DATA: 2,
      play: vi.fn(async () => {
        node.paused = false;
      }),
      pause: vi.fn(() => {
        node.paused = true;
      }),
    };
    try {
      f.start(false);
      if (phase === "opening") await vi.waitFor(() => expect(open).toBeTypeOf("function"));
      if (phase === "first-frame" || phase === "compatible-retry")
        await vi.waitFor(() => expect(f.controller.source()).toBeDefined());
      f.controller.pause();
      if (phase === "compatible-retry") f.controller.fail(f.controller.current()!, 3);
      if (phase === "preparation") finish(0.5);
      if (phase === "opening") open({ url: "video:ready", release: f.release });
      await vi.waitFor(() => expect(f.controller.source()).toBeDefined());
      const selected = f.controller.current()!;
      expect(f.controller.status()).toBe("paused");
      f.controller.attach(selected, node as unknown as HTMLVideoElement);
      await Promise.resolve();
      await Promise.resolve();
      f.controller.loadedFrame(selected, node as unknown as HTMLVideoElement);
      await Promise.resolve();
      expect(node.play).not.toHaveBeenCalled();
      f.controller.resume();
      await vi.waitFor(() => expect(node.play).toHaveBeenCalledOnce());
      expect(f.controller.current()).toBe(selected);
    } finally {
      f.dispose();
    }
  },
);

it("late video Playing/Ended callbacks cannot undo a source handoff or advance its queue", async () => {
  const f = fixture();
  const node = {
    paused: true,
    currentTime: 2,
    volume: 1,
    readyState: 4,
    HAVE_CURRENT_DATA: 2,
    play: vi.fn(async () => {
      node.paused = false;
    }),
    pause: vi.fn(() => {
      node.paused = true;
    }),
  };
  try {
    f.start(true);
    await vi.waitFor(() => expect(f.controller.source()).toBeDefined());
    const selected = f.controller.current()!;
    f.controller.attach(selected, node as unknown as HTMLVideoElement);
    await vi.waitFor(() => expect(node.play).toHaveBeenCalledOnce());
    f.controller.pause();
    node.paused = false;
    f.controller.syncTransport(selected, node as unknown as HTMLVideoElement);
    expect(node.paused).toBe(true);
    expect(f.controller.transportPlaying()).toBe(false);
    node.paused = false;
    f.controller.observe(selected, "playing");
    expect(node.paused).toBe(true);
    f.controller.observe(selected, "ended");
    expect(f.controller.current()).toBe(selected);
    expect(f.controller.status()).toBe("paused");
    f.controller.resume();
    await vi.waitFor(() => expect(node.play).toHaveBeenCalledTimes(2));
  } finally {
    f.dispose();
  }
});
