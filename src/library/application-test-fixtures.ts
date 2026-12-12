import { vi } from "vitest";
import { createRoot } from "solid-js";
import { createApplicationControls } from "./application-controls";
import { installLibraryApplicationControls } from "./application-library-controls";
import { installMediaApplicationControls } from "./application-media-controls";
import type { useLibrary } from "./context";
import type { AccountSession } from "./server";
export function applicationFixture() {
  const owner: AccountSession = {
    server: "https://music.example",
    nativeSession: "account-1",
    account: { id: "reader", username: "Reader", role: "user" },
  };
  let current = true,
    radio: { uuid: string; name: string } | undefined,
    selected: { name: string; endpoint: string } | undefined;
  const row = { index: 4, reference: "track:@phemios/local/one", title: "One", artist: "Example" };
  const player = {
    queue: () => [row, { ...row, index: 9 }],
    busy: () => false,
    error: () => "",
    canStart: () => true,
    state: () => ({ reference: row.reference, duration_ms: 120000 }),
    appendReference: vi.fn(
      async (_reference?: string, load?: (current: () => boolean) => Promise<unknown>) =>
        load ? ((await load(() => true)) ? 2 : 0) : 2,
    ),
    removeOccurrence: vi.fn(async () => true),
    clearQueue: vi.fn(async () => true),
    playQueueOccurrence: vi.fn(async () => true),
    volume: vi.fn(async () => {}),
    seek: vi.fn(async () => {}),
  };
  const station = {
    uuid: "00000000-0000-4000-8000-000000000001",
    name: "Example radio",
    country: "France",
    tags: "jazz",
    codec: "MP3",
    bitrate: 192,
  };
  const podcast = {
    url: "https://podcast.example/feed",
    title: "Example podcast",
    author: "Example",
    episodes: [
      {
        id: "episode-one",
        title: "First episode",
        url: "https://podcast.example/one.mp3",
        date: null,
        duration: 180,
        summary: "",
      },
    ],
  };
  const mtv = {
    active: () => false,
    paused: () => false,
    error: () => "",
    channel: () => "1stday",
    year: () => undefined,
    media: () => undefined,
    start: vi.fn(async (select?: () => void) => {
      select?.();
    }),
    selectProgramme: vi.fn((..._args: unknown[]): unknown => undefined),
    pauseForHandoff: vi.fn(async () => {}),
    stop: vi.fn((..._args: unknown[]): unknown => undefined),
    setVolume: vi.fn((..._args: unknown[]): unknown => undefined),
    seek: vi.fn((..._args: unknown[]): unknown => undefined),
  };
  const presentation = {
    devices: () => [{ name: "Living room", endpoint: "192.0.2.1:8009" }],
    selected: () => selected,
    active: () => false,
    busy: () => false,
    kind: () => "chromecast",
    status: () => "idle",
    content: () => "video",
    error: () => "",
    paired: () => false,
    pin: () => "a".repeat(64),
    trusted: () => false,
    discover: vi.fn(async () => {}),
    select: vi.fn(async (device: { name: string; endpoint: string }) => {
      selected = device;
    }),
    begin: vi.fn(async () => {}),
    setTrusted: vi.fn((..._args: unknown[]): unknown => undefined),
    stop: vi.fn(async () => {}),
  };
  const library = {
    player,
    mtv,
    presentation,
    source: () => "local",
    session: () => owner,
    trackSources: () => [{ source: "local", scannedAt: 1 }],
    albums: () => [],
    applicationControls: undefined as unknown as ReturnType<typeof createApplicationControls>,
    updateAnnotation: vi.fn((..._args: unknown[]): unknown => undefined),
    savedSettings: { ready: () => true, flush: vi.fn(async () => {}), error: () => "" },
    idleSession: {
      minutes: () => 30,
      setMinutes: vi.fn((..._args: unknown[]): unknown => undefined),
      error: () => "",
      activity: vi.fn((..._args: unknown[]): unknown => undefined),
    },
    parental: {
      status: () => ({ policy: { enabled: false } }),
      radioAllowed: vi.fn(() => true),
      podcastsAllowed: vi.fn(() => true),
      podcastAllowed: vi.fn(() => true),
    },
    radio: {
      station: () => radio,
      status: () => (radio ? "playing" : "idle"),
      error: () => "",
      start: vi.fn(async (value: typeof station) => {
        radio = value;
      }),
      pause: vi.fn((..._args: unknown[]): unknown => undefined),
      resume: vi.fn(async () => {}),
      stop: vi.fn((..._args: unknown[]): unknown => undefined),
      changeVolume: vi.fn((..._args: unknown[]): unknown => undefined),
    },
    podcastSubscriptions: { feeds: () => [podcast], ready: () => true },
    podcast: {
      episode: () => undefined,
      status: () => "idle",
      error: () => "",
      start: vi.fn(async () => {}),
      pause: vi.fn((..._args: unknown[]): unknown => undefined),
      resume: vi.fn(async () => {}),
      stop: vi.fn((..._args: unknown[]): unknown => undefined),
      changeVolume: vi.fn((..._args: unknown[]): unknown => undefined),
      duration: () => 180,
      seek: vi.fn((..._args: unknown[]): unknown => undefined),
    },
    albumVideo: {
      current: () => undefined,
      changeVolume: vi.fn((..._args: unknown[]): unknown => undefined),
      seek: vi.fn((..._args: unknown[]): unknown => undefined),
    },
  };
  let dispose!: () => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    library.applicationControls = createApplicationControls();
    installLibraryApplicationControls(library as unknown as ReturnType<typeof useLibrary>);
    installMediaApplicationControls(library as unknown as ReturnType<typeof useLibrary>);
  });
  const admission = { owner, source: "local" as const, current: () => current };
  return {
    library,
    owner,
    player,
    station,
    podcast,
    mtv,
    presentation,
    dispose,
    retire: () => {
      current = false;
    },
    run: (command: Parameters<typeof library.applicationControls.execute>[0]) =>
      library.applicationControls.execute(command, admission),
  };
}
