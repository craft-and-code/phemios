import type { MtvMediaControl } from "./media-control";
import type { MtvBookmark } from "./bookmark";
import { createEffect, createMemo, createSignal, onCleanup, untrack, batch } from "solid-js";
import { waitForPlaybackPause } from "../library/playback-handoff";
/** The account owns one retained clip; navigation does not retire it, but account/policy changes do. */
export function createMtvSession(options: {
  identity: () => unknown;
  allowed: () => boolean;
  prepare: (current: () => boolean) => Promise<void>;
  playing: () => boolean;
  volume?: (value: number) => void;
}) {
  const [active, setActive] = createSignal(false),
    [requestedPaused, setPaused] = createSignal(false),
    [displaySuspended, setDisplaySuspended] = createSignal(false),
    [displayRevision, setDisplayRevision] = createSignal(0),
    [bookmark, setBookmark] = createSignal<MtvBookmark>(),
    [observed, setObserved] = createSignal("idle"),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [channel, setChannel] = createSignal("1stday"),
    [year, setYear] = createSignal<number>(),
    [media, setMedia] = createSignal<MtvMediaControl>();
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
    setChannel("1stday");
    setYear(undefined);
    setMedia(undefined);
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
    channel,
    year,
    media,
    setVolume(value: number) {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw Error("Invalid MTV volume");
      setMedia((old) => ({ ...old, volume: value }));
      options.volume?.(value);
    },
    seek(position_ms: number) {
      const clip = bookmark();
      if (
        !active() ||
        !clip ||
        !Number.isSafeInteger(position_ms) ||
        position_ms < 0 ||
        position_ms > 604800000
      )
        throw Error("MTV needs a confirmed current clip before seeking");
      setMedia((old) => ({
        ...old,
        seek: {
          id: clip.id,
          position: position_ms / 1000,
          revision: (old?.seek?.revision ?? 0) + 1,
        },
      }));
    },
    selectProgramme(channel: string, year: number | undefined) {
      setChannel(channel);
      setYear(year);
      setBookmark(undefined);
      setMedia((old) => (old?.volume === undefined ? undefined : { volume: old.volume }));
    },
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
