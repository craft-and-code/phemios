import { localPlayerCommand } from "./local-player-control";
import { expect, it, vi } from "vitest";
import { controlAudioShortcut, toggleAudioShortcut } from "../navigation/audio-shortcut";
import { mountLibrary } from "./context-test-fixtures";
import { idlePlayback } from "./playback-state";
import {
  artworkAede,
  playbackControl,
  playbackStart,
  playbackState,
  requestAede,
  startLocal,
  syncAede,
} from "../platform/desktop";
import { browserRadioMedia } from "../radio/playback";
import { browserPodcastMedia } from "../podcasts/playback";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return {
    ...(await mockLibraryDesktop()),
    artworkAede: vi.fn(),
    playbackControl: vi.fn(),
    playbackStart: vi.fn(),
    playbackState: vi.fn(),
    resolveRadio: vi.fn(async (uuid: string) => ({
      stationuuid: uuid,
      url: "https://radio.example/live.mp3",
    })),
  };
});
vi.mock("../radio/playback", async (original) => ({
  ...(await original<typeof import("../radio/playback")>()),
  browserRadioMedia: vi.fn(),
}));
vi.mock("../podcasts/playback", async (original) => ({
  ...(await original<typeof import("../podcasts/playback")>()),
  browserPodcastMedia: vi.fn(),
}));
function mockMedia() {
  const media = {
    playedMs: () => 0,
    source: vi.fn(),
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    release: vi.fn(),
    volume: vi.fn(),
    seek: vi.fn(),
    callbacks: vi.fn(),
  };
  vi.mocked(browserRadioMedia).mockReturnValue(media);
  vi.mocked(browserPodcastMedia).mockReturnValue(media);
  return media;
}
const station = {
  uuid: "12345678-1234-1234-1234-123456789012",
  name: "Fixture Radio",
  country: "France",
  tags: "rock",
  codec: "MP3",
  bitrate: 128,
};
const episode = {
  id: "fixture-episode",
  title: "Fixture Episode",
  url: "https://podcast.example/episode.mp3",
  date: null,
  duration: 60,
  summary: "",
};
const feed = {
  url: "https://podcast.example/feed.xml",
  title: "Fixture Podcast",
  author: "Fixture",
  episodes: [episode],
};

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    (["configuration", "native-start"] as const).map((phase) => ({ source, phase })),
  ),
)(
  "waits for a pending music $phase before admitting $source in one click",
  async ({ source, phase }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let status: "playing" | "paused" | "idle" = "playing";
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status,
      reference: status !== "idle" ? "track:@phemios/local/one" : "",
      total: status !== "idle" ? 1 : 0,
      position_ms: 250,
    }));
    vi.mocked(playbackControl).mockImplementation(async (command) => {
      if (command === "stop") status = "idle";
      if (command === "pause") status = "paused";
    });
    let finish!: () => void;
    const pending = () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      });
    if (phase === "configuration") vi.mocked(playbackControl).mockImplementationOnce(pending);
    else vi.mocked(playbackStart).mockImplementationOnce(pending);
    const album = {
      reference: "release:@phemios/local/one",
      title: "Fixture Release",
      artist: null,
      year: null,
      compilation: false,
      tags: [],
    };
    const starting = library.player.start(
      [{ reference: "track:@phemios/local/one", title: "First", duration_ms: 1000, analyses: [] }],
      album,
      "Fixture Artist",
    );
    const external = () =>
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
      expect(library.player.busy()).toBe(true);
      expect(library.player.state().status).toBe("idle");
      const switching = external();
      await Promise.resolve();
      expect(media.play).not.toHaveBeenCalled();
      finish();
      await starting;
      await vi.advanceTimersByTimeAsync(25);
      await switching;
      expect(library[source].error()).toBe("");
      expect(media.play).toHaveBeenCalledOnce();
      expect(library.player.state().status).toBe("paused");
      expect(library.player.state().position_ms).toBe(250);
    } finally {
      finish?.();
      await starting;
    }
  },
);

it.each([
  { source: "radio", retirement: "stop" },
  { source: "podcast", retirement: "stop" },
  { source: "podcast", retirement: "logout" },
] as const)(
  "retires $source handoff during native Pause after $retirement",
  async ({ source, retirement }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let status: "playing" | "paused" | "idle" = "playing";
    vi.mocked(playbackControl).mockResolvedValue(undefined);
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status,
      reference: status !== "idle" ? "track:@phemios/local/one" : "",
      total: status !== "idle" ? 1 : 0,
    }));
    await library.player.start(
      [{ reference: "track:@phemios/local/one", title: "First", duration_ms: 1000, analyses: [] }],
      {
        reference: "release:@phemios/local/one",
        title: "Fixture",
        artist: null,
        year: null,
        compilation: false,
        tags: [],
      },
      "Fixture Artist",
    );
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = () => {
            status = "paused";
            resolve();
          };
        }),
    );
    const switching =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
      expect(media.play).not.toHaveBeenCalled();
      if (retirement === "logout") await library.disableLocal();
      else library[source].stop();
      finish();
      await switching;
      expect(media.play).not.toHaveBeenCalled();
      expect(library[source].status()).toBe("idle");
      expect(library[source].error()).toBe("");
    } finally {
      finish?.();
      await switching;
    }
  },
);

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    [0, 0.2].map((volume) => ({ source, volume })),
  ),
)("inherits pending volume $volume before admitting $source", async ({ source, volume }) => {
  const library = mountLibrary();
  await library.enableLocal();
  const media = mockMedia();
  let finish!: () => void;
  vi.mocked(playbackControl).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const changing = library.player.volume(volume);
  const switching =
    source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
  try {
    await vi.advanceTimersByTimeAsync(1);
    expect(media.play).not.toHaveBeenCalled();
    finish();
    await changing;
    await switching;
    expect(media.play).toHaveBeenCalledOnce();
    expect(media.volume).toHaveBeenLastCalledWith(volume);
    expect(library[source].volume()).toBe(volume);
  } finally {
    finish?.();
    await changing;
    await switching;
  }
});

it.each(["radio", "podcast"] as const)(
  "keeps a newer %s mute when the preceding native gain replies late",
  async (source) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0.2);
    await library.player.volume(0.7);
    const switching =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.advanceTimersByTimeAsync(1);
      library[source].mute();
      expect(library.player.state().volume).toBe(0);
      finish();
      await changing;
      await switching;
      expect(media.volume).toHaveBeenLastCalledWith(0);
      expect(library.player.state().volume).toBe(0);
      expect(playbackControl).toHaveBeenCalledExactlyOnceWith("volume", 0.2);
    } finally {
      finish?.();
      await changing;
      await switching;
    }
  },
);

it.each([
  { source: "radio", retirement: "stop" },
  { source: "podcast", retirement: "stop" },
  { source: "podcast", retirement: "logout" },
] as const)(
  "retires $source while inherited gain is pending after $retirement",
  async ({ source, retirement }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0.2);
    const switching =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.advanceTimersByTimeAsync(1);
      if (retirement === "logout") await library.disableLocal();
      else library[source].stop();
      finish();
      await changing;
      await switching;
      expect(media.play).not.toHaveBeenCalled();
      expect(library[source].status()).toBe("idle");
      expect(library[source].error()).toBe("");
    } finally {
      finish?.();
      await changing;
      await switching;
    }
  },
);

it.each(["radio", "podcast"] as const)(
  "retains a pending inherited mute when another %s selection replaces the first",
  async (source) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    const start = (next: boolean) =>
      source === "radio"
        ? library.radio.start(
            next ? { ...station, uuid: "12345678-1234-1234-1234-123456789013" } : station,
          )
        : library.podcast.start(feed, next ? { ...episode, id: "second-episode" } : episode);
    await start(false);
    library[source].stop();
    media.play.mockClear();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0);
    const first = start(false);
    let second: Promise<void> | undefined;
    try {
      await vi.advanceTimersByTimeAsync(1);
      second = start(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(media.play).not.toHaveBeenCalled();
      finish();
      await changing;
      await first;
      await second;
      expect(media.play).toHaveBeenCalledOnce();
      expect(media.volume).toHaveBeenLastCalledWith(0);
      expect(library[source].volume()).toBe(0);
    } finally {
      finish?.();
      await changing;
      await first;
      await second;
    }
  },
);

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    [false, true].map((rejected) => ({ source, rejected })),
  ),
)(
  "keeps a newer $source gain across replacement when the old reply is rejected=$rejected",
  async ({ source, rejected }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = () => (rejected ? reject(new Error("retired gain failure")) : resolve());
        }),
    );
    const changing = library.player.volume(0);
    const first =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    let second: Promise<void> | undefined;
    try {
      await vi.advanceTimersByTimeAsync(1);
      library[source].changeVolume(0.3);
      second =
        source === "radio"
          ? library.radio.start({ ...station, uuid: "12345678-1234-1234-1234-123456789013" })
          : library.podcast.start(feed, { ...episode, id: "second-episode" });
      await second;
      expect(media.play).toHaveBeenCalledOnce();
      expect(media.volume).toHaveBeenLastCalledWith(0.3);
      finish();
      await changing;
      await first;
      expect(media.play).toHaveBeenCalledOnce();
      expect(library[source].volume()).toBe(0.3);
      expect(library.player.state().volume).toBe(0.3);
      expect(library.player.error()).toBe("");
    } finally {
      finish?.();
      await changing;
      await first;
      await second;
    }
  },
);

it.each(["radio", "podcast"] as const)(
  "starts a fresh %s login without awaiting the retired account's gain",
  async (source) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0.2);
    const first =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    let next: Promise<void> | undefined;
    try {
      await vi.advanceTimersByTimeAsync(1);
      library[source].stop();
      await library.disableLocal();
      await library.enableLocal();
      next =
        source === "radio"
          ? library.radio.start({ ...station, uuid: "12345678-1234-1234-1234-123456789013" })
          : library.podcast.start(feed, { ...episode, id: "second-episode" });
      await next;
      expect(media.play).toHaveBeenCalledOnce();
      expect(library[source].volume()).toBe(0.5);
      finish();
      await changing;
      await first;
      expect(media.play).toHaveBeenCalledOnce();
      expect(library[source].volume()).toBe(0.5);
      expect(library.player.state().volume).toBe(0.5);
    } finally {
      finish?.();
      await changing;
      await first;
      await next;
    }
  },
);

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    (["mute", "stop"] as const).map((action) => ({ source, action })),
  ),
)(
  "applies $action to the active $source instead of the idle native player",
  async ({ source, action }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    media.play.mockImplementation(async () => {
      const notify = media.callbacks.mock.lastCall?.[0];
      notify?.(source === "podcast" ? "playing" : undefined);
    });
    if (source === "radio") await library.radio.start(station);
    else await library.podcast.start(feed, episode);
    expect(library[source].status()).toBe("playing");
    vi.mocked(playbackControl).mockClear();
    await controlAudioShortcut(action, library);
    if (action === "mute") {
      expect(library[source].volume()).toBe(0);
      expect(media.volume).toHaveBeenLastCalledWith(0);
    } else {
      expect(library[source].status()).toBe("idle");
      expect(media.release).toHaveBeenCalledOnce();
    }
    expect(playbackControl).not.toHaveBeenCalled();
  },
);

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    (["mute", "stop"] as const).map((action) => ({ source, action })),
  ),
)(
  "keeps $source $action authoritative while inherited gain replies late",
  async ({ source, action }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0.2);
    const switching =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.advanceTimersByTimeAsync(1);
      await controlAudioShortcut(action, library);
      finish();
      await changing;
      await switching;
      if (action === "mute") {
        expect(media.play).toHaveBeenCalledOnce();
        expect(media.volume).toHaveBeenLastCalledWith(0);
        expect(library.player.state().volume).toBe(0);
      } else {
        expect(media.play).not.toHaveBeenCalled();
        expect(library[source].status()).toBe("idle");
      }
      expect(playbackControl).toHaveBeenCalledExactlyOnceWith("volume", 0.2);
    } finally {
      finish?.();
      await changing;
      await switching;
    }
  },
);

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    [false, true].map((accountChanged) => ({ source, accountChanged })),
  ),
)(
  "unmutes $source at the current profile's confirmed gain (account changed=$accountChanged)",
  async ({ source, accountChanged }) => {
    const library = mountLibrary();
    await library.enableLocal();
    mockMedia();
    const start = () =>
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    await start();
    library[source].changeVolume(0.9);
    library[source].stop();
    if (accountChanged) {
      await library.disableLocal();
      const owner = {
        server: "https://fixture.example",
        nativeSession: "replacement-session",
        account: { id: "replacement-admin", username: "replacement-admin", role: "admin" as const },
      };
      vi.mocked(startLocal).mockResolvedValueOnce(owner);
      vi.mocked(syncAede).mockResolvedValueOnce({
        server: owner.server,
        accountId: owner.account.id,
        scannedAt: 1,
        artists: [],
        albums: [],
      });
      await library.enableLocal();
    }
    vi.mocked(playbackControl).mockResolvedValue(undefined);
    await library.player.volume(0.2);
    await library.player.toggleMute();
    expect(library.player.state().volume).toBe(0);
    await start();
    expect(library[source].volume()).toBe(0);
    library[source].mute();
    expect(library[source].volume()).toBe(0.2);
    expect(library.player.state().volume).toBe(0.2);
  },
);

it.each(["radio", "podcast"] as const)(
  "does not replace a connecting %s with the page's contextual album on Space",
  async (source) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    let finish!: () => void;
    vi.mocked(playbackControl).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const changing = library.player.volume(0.2);
    const switching =
      source === "radio" ? library.radio.start(station) : library.podcast.start(feed, episode);
    try {
      await vi.advanceTimersByTimeAsync(1);
      expect(library[source].status()).toBe("connecting");
      expect(library.player.queue()).toHaveLength(0);
      await toggleAudioShortcut(library, "release:@phemios/local/fixture");
      expect(library[source].status()).toBe("connecting");
      finish();
      await changing;
      await switching;
      expect(media.play).toHaveBeenCalledOnce();
    } finally {
      finish?.();
      await changing;
      await switching;
    }
  },
);

it("starts audio without waiting for artwork and defers the next image during admission", async () => {
  const library = mountLibrary();
  const releaseHome = library.waitForHomeArtwork();
  const albums = ["first", "second"].map((id) => ({
    reference: "release:@phemios/local/" + id,
    title: id,
    artist: null,
    year: null,
    compilation: false,
    tags: [],
    cover: true,
  }));
  const [album, next] = albums as [(typeof albums)[number], (typeof albums)[number]];
  vi.mocked(syncAede).mockResolvedValue({
    server: "https://fixture.example",
    accountId: "fixture-admin",
    scannedAt: 1,
    artists: [],
    albums,
  });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const bytes = new Uint8Array([137]).buffer;
  let finishImage!: (data: ArrayBuffer) => void;
  vi.mocked(artworkAede)
    .mockImplementationOnce(() => new Promise((resolve) => (finishImage = resolve)))
    .mockResolvedValue(bytes);
  await library.enableLocal();
  releaseHome();
  await vi.waitFor(() => expect(finishImage).toBeTypeOf("function"));

  let finishStart!: () => void;
  const reference = "track:@phemios/local/one";
  vi.mocked(playbackControl).mockResolvedValue(undefined);
  vi.mocked(playbackState).mockResolvedValue({
    ...idlePlayback,
    status: "playing",
    reference,
    total: 1,
  });
  vi.mocked(playbackStart).mockImplementationOnce(
    () => new Promise<void>((resolve) => (finishStart = resolve)),
  );
  const starting = library.player.start(
    [{ reference, title: "First", duration_ms: 1000, analyses: [] }],
    album,
    "Fixture Artist",
  );
  try {
    await vi.waitFor(() => expect(finishStart).toBeTypeOf("function"));
    finishImage(bytes);
    await vi.waitFor(() => expect(library.image(album.reference, "cover")).toBeTruthy());
    expect(artworkAede).toHaveBeenCalledExactlyOnceWith(album.reference, "cover");
    finishStart();
    await starting;
    expect(library.player.state().status).toBe("playing");
    await vi.waitFor(() => expect(library.image(next.reference, "cover")).toBeTruthy());
    expect(artworkAede).toHaveBeenLastCalledWith(next.reference, "cover");
  } finally {
    finishImage(bytes);
    finishStart?.();
    await starting;
  }
});

it.each([false, true])(
  "refreshes Listen Later after a durable PCM visit (legacy=%s)",
  async (legacy) => {
    const library = mountLibrary();
    const first = "track:@phemios/local/one";
    const next = "track:@phemios/local/two";
    const album = {
      reference: "release:@phemios/local/one",
      title: "Fixture Release",
      artist: null,
      year: null,
      compilation: false,
      tags: [],
    };
    const reads = { local: 0, server: 0 };
    let snapshot = {
      ...idlePlayback,
      device: "test-output",
      status: "playing",
      source: "aede",
      transport: "pcm",
      reference: first,
      total: 2,
      queue: [0, 1],
      queue_id: 7,
      ...(legacy ? {} : { history_revision: 0 }),
    };
    let retained = true;
    vi.mocked(playbackControl).mockResolvedValue(undefined);
    vi.mocked(playbackStart).mockResolvedValue(undefined);
    vi.mocked(playbackState).mockImplementation(async () => snapshot);
    const request = vi.mocked(requestAede);
    const fallback = request.getMockImplementation()!;
    await request.withImplementation(
      async (...args) => {
        if (args[0] === "/api/v1/status") return { capabilities: ["listen_later_v1"] };
        if (args[0] !== "/api/me/v1/listen-later") return fallback(...args);
        const origin = args[4];
        if (origin !== "local" && origin !== "server") throw Error("Missing source");
        reads[origin]++;
        return {
          version: 1,
          artists: [],
          items:
            origin === "local" && retained
              ? [
                  {
                    reference: first,
                    title: "First",
                    available: true,
                    added_at: 1,
                    completed_tracks: 0,
                    track_count: 1,
                    progress_limited: false,
                  },
                ]
              : [],
        };
      },
      async () => {
        await library.enableLocal();
        await library.connect("https://fixture.example", "fixture-admin", "fixture");
        await library.sync("server");
        await vi.waitFor(() => expect(library.listenLater?.supported("server")).toBe(true));
        await library.player.start(
          [
            { reference: first, title: "First", duration_ms: 1000, analyses: [] },
            { reference: next, title: "Next", duration_ms: 1000, analyses: [] },
          ],
          album,
          "Fixture Artist",
        );
        expect(library.player.state().status).toBe("playing");
        await vi.waitFor(() => expect(library.listenLater?.state(first)).toBe(true));
        await vi.advanceTimersByTimeAsync(60);
        const before = { ...reads };
        if (!legacy) {
          snapshot = { ...snapshot, index: 1, reference: next, position_ms: 50 };
          await vi.advanceTimersByTimeAsync(60);
          expect(library.player.state().reference).toBe(next);
          expect(reads).toEqual(before);
          expect(library.listenLater?.state(first)).toBe(true);
        }
        retained = false;
        snapshot = legacy
          ? { ...snapshot, history_confirmed: true }
          : { ...snapshot, history_revision: 1 };
        await vi.advanceTimersByTimeAsync(60);
        await vi.waitFor(() => expect(library.listenLater?.state(first)).toBe(false));
        expect(reads).toEqual({ ...before, local: before.local + 1 });
        expect(library.player.state().history_confirmed).toBe(legacy);
        if (!legacy) {
          const beforeStop = library.listeningCheckpoint("local");
          vi.mocked(playbackControl).mockImplementationOnce(async () => {
            snapshot = { ...snapshot, status: "idle", history_revision: 2 };
          });
          await library.player.action("stop");
          expect(library.listeningCheckpoint("local")).not.toBe(beforeStop);
          expect(library.listeningCheckpoint("server")).toBeUndefined();
          expect(library.player.nativeState().history_revision).toBe(2);
          const stopped = library.listeningCheckpoint("local");
          await library.player.seek(0);
          expect(library.listeningCheckpoint("local")).toBe(stopped);
        }
      },
    );
  },
);

it("fades a playing radio across a buffering interval and preserves its listening volume", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  const media = mockMedia();
  let played = 1000;
  media.playedMs = () => played;
  await library.radio.start(station);
  const [playing, waiting] = media.callbacks.mock.lastCall!;
  playing();
  library.radio.changeVolume(0.8);
  expect(library.sleepTimer.start("1")).toBe(true);
  // A brief stall overlaps the timer deadline.
  await vi.advanceTimersByTimeAsync(59500);
  waiting();
  await vi.advanceTimersByTimeAsync(1000);
  expect(library.sleepTimer.phase()).toBe("fading");
  playing();
  played += 5000;
  await vi.advanceTimersByTimeAsync(25);
  expect(media.volume).toHaveBeenLastCalledWith(0.4);
  played += 5000;
  await vi.advanceTimersByTimeAsync(25);
  expect(media.volume).toHaveBeenLastCalledWith(0);
  expect(library.radio.status()).toBe("paused");
  expect(library.radio.volume()).toBe(0.8);
});

it("keeps two nearby covers in flight ahead of background artwork and reuses the same decoded URL", async () => {
  const library = mountLibrary();
  const releaseHome = library.waitForHomeArtwork();
  const albums = ["offscreen", "next", "nearest"].map((title) => ({
    reference: "release:@phemios/local/" + title,
    title,
    artist: null,
    year: null,
    compilation: false,
    tags: [],
    cover: true,
  }));
  vi.mocked(syncAede).mockResolvedValue({
    server: "https://fixture.example",
    accountId: "fixture-admin",
    scannedAt: 1,
    artists: [],
    albums,
  });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const callbacks = new Map<string, (data: ArrayBuffer) => void>();
  const bytes = new Uint8Array([137]).buffer;
  vi.mocked(artworkAede).mockImplementation(
    (reference) => new Promise((resolve) => callbacks.set(reference, resolve)),
  );
  await library.enableLocal();
  const [offscreen, next, nearest] = albums.map((album) => album.reference) as [
    string,
    string,
    string,
  ];
  const stop = library.prioritizeVisibleArtwork(nearest, ["cover"]);
  const stopNext = library.prioritizeVisibleArtwork(next, ["cover"]);
  releaseHome();
  try {
    await vi.waitFor(() => expect([...callbacks.keys()]).toEqual([nearest, next]));
    callbacks.get(nearest)!(bytes);
    callbacks.get(next)!(bytes);
    await vi.waitFor(() => expect(callbacks.has(offscreen)).toBe(true));
    callbacks.get(offscreen)!(bytes);
    const url = library.image(nearest, "cover");
    expect(url).toBeTruthy();
    stop();
    const revisit = library.prioritizeVisibleArtwork(nearest, ["cover"]);
    expect(library.image(nearest, "cover")).toBe(url);
    expect(artworkAede).toHaveBeenCalledTimes(3);
    revisit();
  } finally {
    callbacks.forEach((finish) => finish(bytes));
    stopNext();
  }
});

it("changes meter scales during playback without issuing a transport command or resetting telemetry", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  const reference = "track:@phemios/local/one";
  const album = {
    reference: "release:@phemios/local/one",
    title: "Fixture Release",
    artist: null,
    year: null,
    compilation: false,
    tags: [],
  };
  let position = 200;
  let ppmLevels = [0.63, 0.65];
  vi.mocked(playbackStart).mockResolvedValue(undefined);
  vi.mocked(playbackControl).mockResolvedValue(undefined);
  vi.mocked(playbackState).mockImplementation(async () => ({
    ...idlePlayback,
    status: "playing",
    total: 1,
    queue: [0],
    queue_id: 12,
    reference,
    position_ms: position,
    ppm_levels: ppmLevels,
  }));
  await library.player.start(
    [{ reference, title: "First", duration_ms: 1000, analyses: [] }],
    album,
    "Fixture Artist",
  );
  const commands = vi.mocked(playbackControl).mock.calls.length;
  const starts = vi.mocked(playbackStart).mock.calls.length;
  for (const mode of ["ppm-iia", "ppm-iib", "rms-peak"]) {
    library.playbackMeter.choose(mode);
    expect(library.playbackMeter.mode()).toBe(mode);
    expect(library.player.state().ppm_levels).toEqual(ppmLevels);
    position += 60;
    ppmLevels = ppmLevels.map((amplitude) => amplitude + 0.05);
    await vi.advanceTimersByTimeAsync(60);
    expect(library.player.state()).toMatchObject({
      status: "playing",
      reference,
      queue_id: 12,
      position_ms: position,
      ppm_levels: ppmLevels,
    });
  }
  expect(playbackControl).toHaveBeenCalledTimes(commands);
  expect(playbackStart).toHaveBeenCalledTimes(starts);
});

it("MCP playback uses the shared player queue, observed clock and footer pause/next transport", async () => {
  const library = mountLibrary();
  await library.enableLocal();
  mockMedia();
  const owner = library.localSession()!;
  const read = vi.mocked(requestAede).getMockImplementation();
  const album = {
    reference: "release:@phemios/local/relay",
    title: "Relay Album",
    artist: null,
    year: 1983,
    compilation: false,
    tags: [],
  };
  vi.mocked(requestAede).mockImplementation(async (path, ...args) =>
    path === "/api/v1/presentation/playback"
      ? {
          items: ["one", "two"].map((key, index) => ({
            reference: `track:@phemios/local/${key}`,
            title: `Track ${index + 1}`,
            release: album.reference,
            album,
            number: index + 1,
            album_total: 2,
            duration_ms: 5000,
          })),
        }
      : read?.(path, ...args),
  );
  let status: "playing" | "paused" = "playing",
    index = 0;
  vi.mocked(playbackState).mockImplementation(async () => ({
    ...idlePlayback,
    status,
    reference: `track:@phemios/local/${index === 0 ? "one" : "two"}`,
    index,
    total: 2,
    position_ms: 1234,
    duration_ms: 5000,
    history_confirmed: true,
  }));
  vi.mocked(playbackControl).mockImplementation(async (action) => {
    if (action === "pause") status = "paused";
    if (action === "resume") status = "playing";
    if (action === "next") index = 1;
  });
  const playing = await localPlayerCommand(library, owner, () => true, {
    action: "play",
    reference: "release:relay",
  });
  expect(playing).toMatchObject({
    player: "phemios",
    status: "playing",
    position_ms: 1234,
    history_confirmed: true,
  });
  expect(library.player.queue()).toHaveLength(2);
  expect(library.player.current()?.title).toBe("Track 1");
  expect(playbackStart).toHaveBeenCalledOnce();
  await toggleAudioShortcut(library, "", { intent: "pause" });
  expect(library.player.state().status).toBe("paused");
  await localPlayerCommand(library, owner, () => true, { action: "resume" });
  await controlAudioShortcut("next", library);
  expect(library.player.current()?.title).toBe("Track 2");
  await localPlayerCommand(library, owner, () => true, { action: "pause" });
  expect(library.player.state().status).toBe("paused");
  expect(playbackStart).toHaveBeenCalledOnce();
});

it.each(
  (["radio", "podcast"] as const).flatMap((source) =>
    (["queue", "resume", "next", "previous"] as const).map((command) => ({ source, command })),
  ),
)(
  "retires $source before the retained music queue executes $command",
  async ({ source, command }) => {
    const library = mountLibrary();
    await library.enableLocal();
    const media = mockMedia();
    media.play.mockImplementation(async () => {
      media.callbacks.mock.lastCall?.[0]?.(source === "podcast" ? "playing" : undefined);
    });
    const references = ["track:@phemios/local/one", "track:@phemios/local/two"];
    let index = command === "previous" ? 1 : 0;
    let status: "playing" | "paused" = "playing";
    const handoffs: { command: string; sourceStatus: string; released: number }[] = [];
    vi.mocked(playbackState).mockImplementation(async () => ({
      ...idlePlayback,
      status,
      reference: references[index]!,
      index,
      total: 2,
      queue: [0, 1],
      queue_id: 12,
    }));
    vi.mocked(playbackControl).mockImplementation(async (action, value) => {
      if (action === "pause") status = "paused";
      if (["jump", "resume", "next", "previous"].includes(action)) {
        handoffs.push({
          command: action,
          sourceStatus: library[source].status(),
          released: media.release.mock.calls.length,
        });
        if (action === "jump") index = Number(value);
        if (action === "next") index++;
        if (action === "previous") index--;
        status = "playing";
      }
    });
    await library.player.startPreparedSelection(
      references.map((reference) => ({
        reference,
        title: reference,
        artist: "Fixture Artist",
        album: null,
        number: 1,
        albumTotal: 2,
      })),
    );
    if (source === "radio") await library.radio.start(station);
    else await library.podcast.start(feed, episode);
    expect(library[source].status()).toBe("playing");
    expect(library.player.state().status).toBe("paused");
    expect(media.release).not.toHaveBeenCalled();
    if (command === "queue") await library.player.playQueueOccurrence(1);
    else await library.player.action(command);
    expect(handoffs).toEqual([
      { command: command === "queue" ? "jump" : command, sourceStatus: "idle", released: 1 },
    ]);
    expect(library.player.error()).toBe("");
    expect(library.player.state().status).toBe("playing");
  },
);
