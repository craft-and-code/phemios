import { createEffect, createRoot, createSignal, getOwner, runWithOwner, untrack } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlaybackPage } from "./PlaybackPage";

const fixture = vi.hoisted(() => ({
  queue: vi.fn(),
  control: vi.fn(),
}));
function element(): object {
  return {
    get firstChild() {
      return element();
    },
    classList: { toggle() {} },
    setAttribute() {},
    removeAttribute() {},
  };
}
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
  classList: () => {},
  use: (callback: (node: unknown) => void, node: unknown) => untrack(() => callback(node)),
}));
vi.mock("../navigation/ViewSession", () => ({
  useViewSession: () => ({
    control: fixture.control,
    playbackOrbit: [() => [0, 0], () => {}],
  }),
}));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    player: {
      current: () => undefined,
      state: () => ({ status: "idle" }),
      visualState: () => ({ status: "idle" }),
      seekPosition: () => 0,
    },
    albumVideo: { current: () => undefined },
    radio: { station: () => undefined, status: () => "idle" },
    podcast: { episode: () => undefined },
    tasks: { jobs: () => [] },
  }),
}));
vi.mock("../platform/desktop", () => ({ isNative: () => false }));
vi.mock("../radio/logo-provider", () => ({ loadRadioLogo: vi.fn() }));
vi.mock("../library/account-preferences", () => ({
  interfacePreferences: { getItem: () => null },
}));
vi.mock("../library/track-lyrics", () => ({
  createTrackLyrics: () => ({ lyrics: () => undefined, error: () => "" }),
}));
vi.mock("../library/lyrics", () => ({
  createTimedLyricPlayback: () => ({ cues: () => [], index: () => 0, cue: () => undefined }),
}));
vi.mock("../visualizer/untimed-lyrics", () => ({
  createUntimedLyrics: () => ({ index: () => 0, lines: () => [] }),
}));
vi.mock("../components/PlaybackQueue", () => ({ PlaybackQueue: fixture.queue }));
vi.mock("../components/PlaybackVisualControls", () => ({
  PlaybackVisualControls: () => undefined,
}));
vi.mock("../components/PlaybackViewActions", () => ({ PlaybackViewActions: () => undefined }));
vi.mock("../components/PlaybackDsp", () => ({
  PlaybackDsp: () => undefined,
  PlaybackDspReset: () => undefined,
}));
vi.mock("../components/EmptyState", () => ({ EmptyState: () => undefined }));

beforeEach(() => {
  fixture.control.mockImplementation(() => [() => true, () => {}]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fixture.queue.mockClear();
});

it.each([
  { presentationOnly: false, visible: true, drawers: 1 },
  { presentationOnly: true, visible: true, drawers: 0 },
  { presentationOnly: false, visible: false, drawers: 0 },
])("keeps the shared queue on the visible computer view ($presentationOnly, $visible)", (state) => {
  vi.stubGlobal("window", new EventTarget());
  const dispose = createRoot((dispose) => {
    PlaybackPage({ ...state, onYear: () => {}, videoArtist: undefined });
    return dispose;
  });
  try {
    expect(fixture.queue).toHaveBeenCalledTimes(state.drawers);
  } finally {
    dispose();
  }
});

it.each([true, false])(
  "handles a queue shortcut once with a TV view (computer visible: %s)",
  (visible) => {
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    const mounted = createRoot((dispose) => {
      const [queue, setQueue] = createSignal(false);
      fixture.control.mockImplementation((key: string) =>
        key === "playbackQueue" ? [queue, setQueue] : [() => false, () => {}],
      );
      PlaybackPage({ visible, onYear: () => {}, videoArtist: undefined });
      PlaybackPage({
        presentationOnly: true,
        visible: true,
        onYear: () => {},
        videoArtist: undefined,
      });
      return { dispose, queue, owner: getOwner() };
    });
    try {
      runWithOwner(mounted.owner, () => target.dispatchEvent(new Event("phemios-queue-toggle")));
      expect(mounted.queue()).toBe(visible);
      runWithOwner(mounted.owner, () => target.dispatchEvent(new Event("phemios-queue-toggle")));
      expect(mounted.queue()).toBe(false);
    } finally {
      mounted.dispose();
    }
    runWithOwner(mounted.owner, () => target.dispatchEvent(new Event("phemios-queue-toggle")));
    expect(mounted.queue()).toBe(false);
  },
);
