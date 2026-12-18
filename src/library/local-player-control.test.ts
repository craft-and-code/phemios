import { beforeEach, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import { createLocalPlayerControl, localPlayerCommand } from "./local-player-control";
import type { useLibrary } from "./context";
import type { AccountSession } from "./server";
import { idlePlayback } from "./playback-state";
import { listenForLocalPlayer, requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  listenForLocalPlayer: vi.fn(),
  requestAede: vi.fn(),
}));
const owner: AccountSession = {
  nativeSession: "1",
  server: "https://local.example",
  account: { id: "reader", username: "Reader", role: "user" },
};
function fixture() {
  let state = {
    ...idlePlayback,
    status: "playing" as typeof idlePlayback.status,
    reference: "track:@phemios/local/one",
    total: 1,
  };
  const player = {
    busy: vi.fn(() => false),
    canStep: vi.fn<(direction: -1 | 1) => boolean>(() => true),
    state: () => state,
    current: () => ({ title: "First" }),
    queue: () => [{ reference: state.reference }],
    error: () => "",
    canStart: vi.fn(() => true),
    transportRevision: () => 0,
    readSelection: vi.fn(async (load: (current: () => boolean) => Promise<unknown>) => {
      await load(() => true);
    }),
    startReference: vi.fn(async (reference: string) => {
      state = { ...state, reference };
    }),
    togglePlayback: vi.fn(async () => {
      state = { ...state, status: state.status === "playing" ? "paused" : "playing" };
    }),
    action: vi.fn(async (action: string) => {
      if (action === "stop") state = { ...state, status: "idle" };
    }),
  };
  const library = {
    player,
    localSession: () => owner,
    session: () => owner,
    source: () => "local",
    accountChanging: () => false,
    trackSources: () => [],
    albums: () => [],
    parental: { available: () => true, viewScope: () => "policy" },
    radio: { station: () => undefined },
    podcast: { episode: () => undefined },
    albumVideo: { current: () => undefined },
  } as unknown as ReturnType<typeof useLibrary>;
  return { library, player };
}
beforeEach(() => {
  vi.mocked(listenForLocalPlayer).mockReset();
});
it("starts exactly the visible Phémios player with a qualified local catalogue reference", async () => {
  const { library, player } = fixture();
  const result = await localPlayerCommand(library, owner, () => true, {
    action: "play",
    reference: "release:example|album|/music/example",
  });
  expect(player.startReference).toHaveBeenCalledExactlyOnceWith(
    "release:@phemios/local/example|album|/music/example",
  );
  expect(result).toMatchObject({ player: "phemios", account: "reader", status: "playing" });
});
it("dispatches exact collections through selection playback without an album lookup", async () => {
  const { library, player } = fixture();
  const id = `collection-${"c".repeat(64)}`;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({
      id,
      name: "Evening",
      kind: "manual",
      expression: "",
      can_restore_rule: false,
      revision: "b".repeat(32),
      member_count: 0,
    })
    .mockResolvedValueOnce({ scanned_at: 1, offset: 0, limit: 50, total: 0, items: [] });
  await expect(
    localPlayerCommand(library, owner, () => true, {
      action: "play",
      reference: `collection:${id}`,
    }),
  ).rejects.toThrow(/4096/);
  expect(player.readSelection).toHaveBeenCalledOnce();
  expect(player.startReference).not.toHaveBeenCalled();
  expect(requestAede).toHaveBeenNthCalledWith(
    1,
    "/api/me/v1/collection",
    { id },
    "GET",
    null,
    "local",
    owner,
  );
});
it("pause, resume and stop share the footer transport and retained queue", async () => {
  const { library, player } = fixture();
  expect((await localPlayerCommand(library, owner, () => true, { action: "pause" })).status).toBe(
    "paused",
  );
  await localPlayerCommand(library, owner, () => true, { action: "pause" });
  expect(player.togglePlayback).toHaveBeenCalledTimes(1);
  expect((await localPlayerCommand(library, owner, () => true, { action: "resume" })).status).toBe(
    "playing",
  );
  for (const action of ["next", "previous", "stop"] as const)
    await localPlayerCommand(library, owner, () => true, { action });
  expect(player.action.mock.calls.map(([action]) => action)).toEqual(["next", "previous", "stop"]);
  expect(player.startReference).not.toHaveBeenCalled();
});
it("refuses Next at the end of the native queue instead of acknowledging a no-op", async () => {
  const { library, player } = fixture();
  player.canStep.mockReturnValue(false);
  await expect(localPlayerCommand(library, owner, () => true, { action: "next" })).rejects.toThrow(
    /unavailable/,
  );
  expect(player.action).not.toHaveBeenCalled();
});
it("refuses retired owners, busy players, foreign references and hidden selections", async () => {
  const { library, player } = fixture();
  await expect(
    localPlayerCommand(library, owner, () => false, { action: "pause" }),
  ).rejects.toThrow("changed");
  player.busy.mockReturnValue(true);
  await expect(localPlayerCommand(library, owner, () => true, { action: "pause" })).rejects.toThrow(
    "busy",
  );
  player.busy.mockReturnValue(false);
  for (const reference of ["release:@phemios/server/foreign", "file:/music/one", "release:"])
    await expect(
      localPlayerCommand(library, owner, () => true, { action: "play", reference }),
    ).rejects.toThrow("reference");
  player.canStart.mockReturnValue(false);
  await expect(
    localPlayerCommand(library, owner, () => true, { action: "play", reference: "release:hidden" }),
  ).rejects.toThrow("refused");
  expect(player.startReference).not.toHaveBeenCalled();
});
it("retires a late registration and never admits a command after account replacement", async () => {
  const { library, player } = fixture();
  let finish!: (cleanup: () => Promise<void>) => void;
  vi.mocked(listenForLocalPlayer).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let dispose!: () => void, replace!: (owner: AccountSession | undefined) => void;
  createRoot((cleanup) => {
    dispose = cleanup;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    replace = setSession;
    library.localSession = session;
    library.session = session;
    createLocalPlayerControl(library, vi.fn());
  });
  expect(listenForLocalPlayer).toHaveBeenCalledOnce();
  const callback = vi.mocked(listenForLocalPlayer).mock.calls[0]![1];
  replace(undefined);
  await expect(callback({ action: "pause" })).rejects.toThrow("expired");
  const unlisten = vi.fn(async () => {});
  finish(unlisten);
  await Promise.resolve();
  await Promise.resolve();
  expect(unlisten).toHaveBeenCalledOnce();
  expect(player.togglePlayback).not.toHaveBeenCalled();
  dispose();
});

it("resolves a unique album through the authenticated engine and refuses ambiguous or retired searches", async () => {
  const { library, player } = fixture();
  let total = 1,
    active = true;
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["global_search_v1"] }
      : {
          q: "Example Album",
          kind: "albums",
          scanned_at: 1,
          catalog_revision: "revision",
          groups: {
            albums: {
              items: Array.from({ length: total }, (_, index) => ({
                title: "Example Album",
                detail: "Example Artist",
                reference: `release:@phemios/local/${index === 0 ? "one" : "two"}`,
                release: null,
              })),
              total,
              offset: 0,
              limit: 2,
            },
          },
        },
  );
  await localPlayerCommand(library, owner, () => active, {
    action: "play",
    query: "Example Album",
  });
  expect(player.startReference).toHaveBeenCalledWith("release:@phemios/local/one");
  player.startReference.mockClear();
  total = 2;
  await expect(
    localPlayerCommand(library, owner, () => active, { action: "play", query: "Example Album" }),
  ).rejects.toThrow("exactly one");
  total = 1;
  vi.mocked(requestAede).mockImplementationOnce(async () => {
    active = false;
    return { capabilities: ["global_search_v1"] };
  });
  await expect(
    localPlayerCommand(library, owner, () => active, { action: "play", query: "Example Album" }),
  ).rejects.toThrow("changed");
  expect(player.startReference).not.toHaveBeenCalled();
});

it.each([
  "track:@phemios/server/other",
  "radio:@phemios/local/other",
  "video:@phemios/local/other",
])("routes the shared transport over a queue containing %s", async (reference) => {
  const { library, player } = fixture();
  const local = player.queue();
  player.queue = () => [...local, { reference }];
  await localPlayerCommand(library, owner, () => true, { action: "next" });
  expect(player.action).toHaveBeenCalledWith("next");
});
it("pauses the existing CD transport without launching catalogue playback", async () => {
  const { library, player } = fixture();
  player.state().source = "cd";
  await localPlayerCommand(library, owner, () => true, { action: "pause" });
  expect(player.togglePlayback).toHaveBeenCalledOnce();
  expect(player.startReference).not.toHaveBeenCalled();
});

it("uses the selected server account for exact playback instead of forcing the local engine", async () => {
  const { library, player } = fixture(),
    remote: AccountSession = {
      ...owner,
      nativeSession: "remote-1",
      account: { ...owner.account, id: "remote-reader" },
    };
  library.source = () => "server";
  library.session = () => remote;
  const result = await localPlayerCommand(library, remote, () => true, {
    action: "play",
    reference: "release:example",
  });
  expect(player.startReference).toHaveBeenCalledWith("release:@phemios/server/example");
  expect(result).toMatchObject({ account: "remote-reader", source: "server" });
});

it("pauses an active radio even when no catalogue queue has been prepared", async () => {
  const { library, player } = fixture();
  player.queue = () => [];
  let status = "playing";
  const pause = vi.fn(() => {
    status = "paused";
  });
  library.radio = {
    station: () => ({ name: "Test radio" }),
    status: () => status,
    error: () => "",
    volume: () => 0.5,
    playedMs: () => 0,
    pause,
  } as unknown as typeof library.radio;
  const reply = await localPlayerCommand(library, owner, () => true, { action: "pause" });
  expect(pause).toHaveBeenCalledOnce();
  expect(reply).toMatchObject({ kind: "radio", title: "Test radio", status: "paused" });
  expect(player.togglePlayback).not.toHaveBeenCalled();
});

it("reports the radio's clock and error without leaking the previous album's state", async () => {
  const { library, player } = fixture();
  const old = player.state();
  player.state = () => ({ ...old, duration_ms: 180000, position_ms: 60000, index: 7, total: 12 });
  player.error = () => "Old catalogue error";
  library.radio = {
    station: () => ({ name: "Live radio" }),
    status: () => "playing",
    error: () => "",
    volume: () => 0.4,
    playedMs: () => 5000,
  } as unknown as typeof library.radio;
  const reply = await localPlayerCommand(library, owner, () => true, { action: "status" });
  expect(reply).toMatchObject({
    kind: "radio",
    duration_ms: null,
    position_ms: 5000,
    index: 0,
    total: 1,
    volume: 0.4,
    error: "",
  });
});

it("pauses a connecting radio on the first command despite a stale catalogue error", async () => {
  const { library, player } = fixture();
  let status = "connecting";
  const pause = vi.fn(() => {
    status = "paused";
  });
  player.error = () => "Old catalogue error";
  library.radio = {
    station: () => ({ name: "Live radio" }),
    status: () => status,
    pause,
    error: () => "",
    volume: () => 1,
    playedMs: () => 0,
  } as unknown as typeof library.radio;
  await expect(
    localPlayerCommand(library, owner, () => true, { action: "pause" }),
  ).resolves.toMatchObject({ kind: "radio", status: "paused", error: "" });
  expect(pause).toHaveBeenCalledOnce();
});

it("refuses generic transport while MTV owns playback instead of acknowledging the retained album", async () => {
  const { library, player } = fixture();
  library.mtv = {
    active: () => true,
    paused: () => false,
    media: () => undefined,
  } as typeof library.mtv;
  await expect(localPlayerCommand(library, owner, () => true, { action: "pause" })).rejects.toThrow(
    "MTV",
  );
  expect(player.togglePlayback).not.toHaveBeenCalled();
});
it.each(["podcast", "video"] as const)(
  "reports %s seconds as milliseconds with its own volume",
  async (kind) => {
    const { library } = fixture();
    const media = {
      status: () => "playing",
      position: () => 12.5,
      duration: () => 90,
      error: () => "",
      volume: () => 0.7,
    };
    if (kind === "podcast")
      library.podcast = {
        ...media,
        episode: () => ({ title: "Episode" }),
      } as typeof library.podcast;
    else
      library.albumVideo = {
        ...media,
        current: () => ({}),
        title: () => "Video",
      } as typeof library.albumVideo;
    expect(
      await localPlayerCommand(library, owner, () => true, { action: "status" }),
    ).toMatchObject({
      kind,
      position_ms: 12500,
      duration_ms: 90000,
      volume: 0.7,
      index: 0,
      total: 1,
    });
  },
);

it.each(
  (["radio", "podcast", "video"] as const).flatMap((kind) =>
    (["next", "previous"] as const).map((action) => ({ kind, action })),
  ),
)(
  "refuses unavailable $action on $kind instead of acknowledging a no-op",
  async ({ kind, action }) => {
    const { library, player } = fixture();
    const actor = {
      status: () => "playing",
      error: () => "",
      volume: () => 1,
      position: () => 0,
      duration: () => 60,
      playedMs: () => 0,
    };
    library.player.radioQueueActive = () => false;
    if (kind === "radio")
      library.radio = {
        ...actor,
        station: () => ({ name: "Radio" }),
      } as unknown as typeof library.radio;
    if (kind === "podcast")
      library.podcast = {
        ...actor,
        episode: () => ({ title: "Episode" }),
      } as unknown as typeof library.podcast;
    const step = vi.fn();
    if (kind === "video")
      library.albumVideo = {
        ...actor,
        current: () => ({ queued: false }),
        title: () => "Video",
        canStep: () => false,
        step,
      } as unknown as typeof library.albumVideo;
    await expect(localPlayerCommand(library, owner, () => true, { action })).rejects.toThrow(
      /unavailable/,
    );
    expect(player.action).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
  },
);

it("gives queued video priority over retained lower-priority media for navigation", async () => {
  const { library, player } = fixture();
  library.albumVideo = {
    current: () => ({ queued: true }),
    status: () => "playing",
    title: () => "Video",
    position: () => 0,
    duration: () => 60,
    volume: () => 1,
    error: () => "",
  } as unknown as typeof library.albumVideo;
  library.podcast = {
    episode: () => ({ title: "Retained episode" }),
  } as unknown as typeof library.podcast;
  await localPlayerCommand(library, owner, () => true, { action: "next" });
  expect(player.action).toHaveBeenCalledExactlyOnceWith("next");
});

it.each(["play", "application"] as const)(
  "refuses MCP %s while an account transition is reserved",
  async (action) => {
    const { library, player } = fixture();
    library.accountChanging = () => true;
    const execute = vi.fn(async () => ({ accepted: true }));
    library.applicationControls = { execute } as unknown as typeof library.applicationControls;
    library.idleSession = { activity: vi.fn() } as unknown as typeof library.idleSession;
    const request =
      action === "play"
        ? { action, reference: "release:example" }
        : { action, command: { type: "volume" as const, value: 0.5 } };
    await expect(localPlayerCommand(library, owner, () => true, request)).rejects.toThrow(
      /transition/,
    );
    expect(player.startReference).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  },
);
it("keeps MCP status and capabilities available during a transition without extending idle time", async () => {
  const { library } = fixture();
  library.accountChanging = () => true;
  const activity = vi.fn(),
    execute = vi.fn(async () => ({ commands: ["queue"] }));
  library.idleSession = { activity } as unknown as typeof library.idleSession;
  library.applicationControls = { execute } as unknown as typeof library.applicationControls;
  expect(await localPlayerCommand(library, owner, () => true, { action: "status" })).toMatchObject({
    account_changing: true,
  });
  expect(
    await localPlayerCommand(library, owner, () => true, {
      action: "application",
      command: { type: "capabilities" },
    }),
  ).toMatchObject({ commands: ["queue"] });
  expect(activity).not.toHaveBeenCalled();
});

it("retires an album lookup when an account transition starts before its result arrives", async () => {
  const { library, player } = fixture();
  let changing = false;
  library.accountChanging = () => changing;
  vi.mocked(requestAede).mockImplementation(async (path) => {
    if (path === "/api/v1/status") return { capabilities: ["global_search_v1"] };
    changing = true;
    return {
      q: "Example",
      kind: "albums",
      scanned_at: 1,
      catalog_revision: "fixture",
      groups: {
        albums: {
          offset: 0,
          limit: 2,
          total: 1,
          items: [
            {
              title: "Example",
              detail: "",
              release: null,
              reference: "release:@phemios/local/example",
            },
          ],
        },
      },
    };
  });
  await expect(
    localPlayerCommand(library, owner, () => true, { action: "play", query: "Example" }),
  ).rejects.toThrow(/changed/);
  expect(player.startReference).not.toHaveBeenCalled();
});
