import type { MtvBookmark } from "./bookmark";
import { createEffect, createMemo, createSignal, onCleanup, untrack, batch } from "solid-js";
import { waitForPlaybackPause } from "../library/playback-handoff";
/** The account owns one retained clip; navigation does not retire it, but account/policy changes do. */
export function createMtvSession(options: {
  identity: () => unknown;
  allowed: () => boolean;
  prepare: (current: () => boolean) => Promise<void>;
  playing: () => boolean;
}) {
  const [active, setActive] = createSignal(false),
    [requestedPaused, setPaused] = createSignal(false),
    [displaySuspended, setDisplaySuspended] = createSignal(false),
    [displayRevision, setDisplayRevision] = createSignal(0),
    [bookmark, setBookmark] = createSignal<MtvBookmark>(),
    [observed, setObserved] = createSignal("idle"),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const allowed = createMemo(options.allowed);
  const paused = createMemo(() => requestedPaused() || displaySuspended());
  let generation = 0,
    visited = false;
  const pause = () => {
    generation++;
    if (untrack(() => active() && !paused() && observed() !== "idle")) setObserved("connecting");
    setPaused(true);
    setBusy(false);
  };
  const stop = () => {
    pause();
    setActive(false);
    setDisplaySuspended(false);
    setBookmark(undefined);
    setObserved("idle");
  };
  createEffect(() => {
    options.identity();
    allowed();
    stop();
    visited = false;
    setError("");
  });
  createEffect(() => {
    if (active() && !paused() && options.playing()) pause();
  });
  onCleanup(stop);
  async function start(select?: () => void) {
    if (!allowed() || busy()) return;
    visited = true;
    const identity = options.identity(),
      ticket = ++generation,
      current = () => ticket === generation && identity === options.identity() && allowed();
    setBusy(true);
    setError("");
    try {
      await options.prepare(current);
      if (current()) {
        batch(() => {
          select?.();
          setPaused(false);
          setActive(true);
          // An explicit Play also retries a provider autoplay refusal without changing the clip.
          setDisplayRevision((value) => value + 1);
        });
      }
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  /** No competing output starts until the public player has acknowledged its pause. */
  async function pauseForHandoff(current = () => true) {
    pause();
    await waitForPlaybackPause({
      current,
      busy: () => false,
      status: () => (active() ? observed() : "idle"),
      pause: async () => {},
      refresh: async () => {},
    });
  }
  /** Temporarily mute the display handoff without overriding a competing user's Pause intent. */
  async function suspendDisplay(current = () => true) {
    batch(() => {
      if (active() && observed() !== "idle") setObserved("connecting");
      setDisplaySuspended(true);
      setDisplayRevision((value) => value + 1);
    });
    await waitForPlaybackPause({
      current,
      busy: () => false,
      status: () => (active() ? observed() : "idle"),
      pause: async () => {},
      refresh: async () => {},
    });
  }
  return {
    bookmark,
    captureBookmark: setBookmark,
    displayRevision,
    suspendDisplay,
    restoreDisplay: () => setDisplaySuspended(false),
    active,
    paused,
    playbackPaused: requestedPaused,
    visit: async () => {
      if (!visited) await start();
    },
    busy,
    error,
    start,
    pause,
    stop,
    pauseForHandoff,
    observe: (status: "playing" | "paused" | "connecting") => setObserved(status),
  };
}
