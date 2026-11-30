import { batch, createEffect, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { observeVideoLevel } from "./video-level";
import { captureVideoFrame } from "./video-frame";
import { albumVideoTitle, type AlbumVideo } from "./album-video-model";
import { openAlbumVideoMedia, type AlbumVideoList } from "./album-video";
import type { AccountSession } from "./server";
import type { Album } from "./types";
import type { VideoPlaybackStatus } from "../home/external-listening-model";

type Plan = {
  album: Album;
  owner: AccountSession;
  list: AlbumVideoList;
  index: number;
  follow: boolean;
  queued?: boolean;
  firstNumber?: number;
  albumTotal?: number;
  positionMs?: number;
};
export type VideoSelection = Plan & { video: AlbumVideo };

/** The active video outlives catalogue navigation and retains its initiating Aède session. */
export function createAlbumVideoPlayback(options: {
  audio?: {
    processing: () => boolean;
    volume: (value: number) => void;
    settled: () => Promise<void>;
    portable?: () => boolean;
    level?: () => number;
    captureElement?: (node: HTMLMediaElement) => Promise<() => void>;
  };
  session: (reference: string) => AccountSession | undefined;
  policy: () => string;
  prepare: (current: () => boolean) => Promise<number>;
  beforeResume?: (current: () => boolean) => Promise<void>;
  observe: (held: VideoSelection, status: VideoPlaybackStatus) => void;
  unmutedVolume: () => number;
  rememberVolume: (value: number) => void;
  open?: typeof openAlbumVideoMedia;
}) {
  const [current, setCurrent] = createSignal<VideoSelection>();
  const [launch, setLaunch] = createSignal(0);
  const [compatible, setCompatible] = createSignal(false);
  const [source, setSource] = createSignal<{
    held: VideoSelection;
    url: string;
    meterable: boolean;
    liveFrames: boolean;
  }>();
  const [pausedFrame, setPausedFrame] = createSignal<HTMLCanvasElement>();
  const [transportPlaying, setTransportPlaying] = createSignal(false);
  const [status, setStatus] = createSignal<VideoPlaybackStatus | "loading">("idle");
  const [progress, setProgress] = createSignal(0);
  const [position, setPosition] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [error, setError] = createSignal("");
  const [volume, setVolume] = createSignal(0.5);
  const [level, setLevel] = createSignal(0);
  let releaseMeter: (() => void) | undefined;
  let releaseCapture: (() => void) | undefined;
  let element: HTMLVideoElement | undefined;
  let presentedFrame: number | undefined;
  let audibleVolume = 0.5;
  let policy = "";
  let resumeAt: number | undefined;
  let started = false;
  let freezingAt = 0;
  let seeking: { node: HTMLVideoElement; resume: boolean } | undefined;
  let lastPicture: HTMLCanvasElement | undefined;
  let lastSampleTime = -Infinity;
  let firstFrame: ReturnType<typeof setTimeout> | undefined;
  let pauseCheckpoint: number | undefined;
  let resumeIntent = 0,
    requestedPaused = false;
  const valid = (held: VideoSelection) =>
    current() === held &&
    options.session(held.album.reference) === held.owner &&
    options.policy() === policy;
  function select(plan: Plan, fromLaunch = false) {
    const video = plan.list.items[plan.index];
    if (!video || options.session(plan.album.reference) !== plan.owner) return false;
    if (fromLaunch) policy = options.policy();
    resumeAt = plan.positionMs ? plan.positionMs / 1000 : undefined;
    started = false;
    requestedPaused = false;
    batch(() => {
      setStatus("loading");
      setCompatible(false);
      setProgress(0);
      setPosition(resumeAt ?? 0);
      setPausedFrame(undefined);
      setDuration((video.duration_ms ?? 0) / 1000);
      setError("");
      setCurrent({ ...plan, video });
      if (fromLaunch) setLaunch((value) => value + 1);
    });
    return true;
  }
  function stop() {
    batch(() => {
      setCurrent(undefined);
      setStatus("idle");
    });
  }
  createEffect(() => {
    const held = current();
    if (held && !valid(held)) stop();
  });
  createEffect(
    on([current, compatible], ([held, fallback]) => {
      setSource(undefined);
      setPausedFrame(undefined);
      setTransportPlaying(false);
      element = undefined;
      seeking = undefined;
      lastPicture = undefined;
      lastSampleTime = -Infinity;
      if (!held) return;
      const lifetime = new AbortController();
      let release: (() => void) | undefined;
      const admitted = () => !lifetime.signal.aborted && valid(held);
      onCleanup(() => {
        clearTimeout(firstFrame);
        firstFrame = undefined;
        pauseCheckpoint = undefined;
        releaseCapture?.();
        releaseCapture = undefined;
        releaseMeter?.();
        releaseMeter = undefined;
        setLevel(0);
        cancelPresentation();
        element?.pause();
        options.observe(held, "idle");
        if (release) release();
        else lifetime.abort();
      });
      void (async () => {
        try {
          if (!fallback) {
            const value = await options.prepare(admitted);
            if (!admitted()) return;
            setVolume(value);
            audibleVolume = value || options.unmutedVolume();
          }
          const media = await (options.open ?? openAlbumVideoMedia)(
            held.album.reference,
            held.owner,
            held.list,
            held.video,
            admitted,
            setProgress,
            { compatible: fallback, signal: lifetime.signal },
          );
          if (!media) return;
          if (!admitted()) {
            media.release();
            return;
          }
          release = media.release;
          if (requestedPaused) setStatus("paused");
          setSource({
            held,
            url: media.url,
            meterable: !!media.meterable,
            liveFrames:
              media.url.startsWith("phemios-video:") ||
              (typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc."),
          });
        } catch (failure) {
          if (!admitted()) return;
          setStatus("error");
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      })();
    }),
  );
  function resume() {
    requestedPaused = false;
    const node = element,
      held = current(),
      ticket = ++resumeIntent;
    if (!node || !held) return;
    const admitted = () => ticket === resumeIntent && element === node && valid(held);
    const play = () => {
      if (!admitted()) return;
      if (seeking?.node === node) {
        seeking.resume = true;
        setTransportPlaying(true);
        return;
      }
      clearTimeout(firstFrame);
      firstFrame = undefined;
      pauseCheckpoint = undefined;
      setTransportPlaying(true);
      const playing = options.audio
        ? options.audio.settled().then(async () => {
            const release = await options.audio?.captureElement?.(node);
            if (!admitted()) {
              release?.();
              return;
            }
            releaseCapture = release;
            return node.play();
          })
        : node.play();
      void playing.catch(() => {
        if (element !== node) return;
        setTransportPlaying(!node.paused);
        // A browser can require Play again once a legacy download is ready.
        if (status() === "loading") setStatus("paused");
      });
    };
    if (!options.beforeResume) {
      play();
      return;
    }
    void options
      .beforeResume(admitted)
      .then(play)
      .catch((failure) => {
        if (!admitted()) return;
        setTransportPlaying(false);
        setStatus("paused");
        setError(failure instanceof Error ? failure.message : String(failure));
      });
  }
  function attach(held: VideoSelection, node: HTMLVideoElement) {
    if (valid(held) && /^(?:phemios-video|blob):/.test(source()?.url ?? "")) {
      // Private grants stay on the inline decoder; the native window share owns AirPlay.
      node.disableRemotePlayback = true;
      node.setAttribute("disableremoteplayback", "");
      node.setAttribute("x-webkit-wirelessvideoplaybackdisabled", "");
      if ("webkitWirelessVideoPlaybackDisabled" in node)
        (
          node as HTMLVideoElement & { webkitWirelessVideoPlaybackDisabled: boolean }
        ).webkitWirelessVideoPlaybackDisabled = true;
    }
    queueMicrotask(() => {
      if (!valid(held)) return;
      element = node;
      const media = source();
      if (media?.meterable && !options.audio?.portable?.())
        releaseMeter = observeVideoLevel(node, setLevel, media.liveFrames);
      node.volume = options.audio?.processing() ? 1 : volume();
      options.audio?.volume(volume());
      // Play on a decoded frame when available. Until then WebKit can expose an estimated clock.
      if (requestedPaused) return;
      if (node.readyState < node.HAVE_CURRENT_DATA) {
        firstFrame = setTimeout(() => {
          if (!requestedPaused && valid(held) && element === node) resume();
        }, 350);
      } else resume();
    });
  }
  function nextIndex(direction: -1 | 1) {
    const held = current();
    if (!held) return;
    for (
      let index = held.index + direction;
      index >= 0 && index < held.list.items.length;
      index += direction
    ) {
      const video = held.list.items[index]!;
      if (!held.list.excluded?.includes(video.selection_key ?? video.id)) return index;
    }
  }
  const canStep = (direction: -1 | 1) => nextIndex(direction) !== undefined;
  function step(direction: -1 | 1) {
    const held = current(),
      index = nextIndex(direction);
    if (held && index !== undefined) select({ ...held, index, positionMs: 0 });
  }
  function observe(held: VideoSelection, next: VideoPlaybackStatus) {
    if (!valid(held)) return;
    if (requestedPaused && ["playing", "connecting", "ended"].includes(next)) {
      if (next === "playing") element?.pause();
      return;
    }
    batch(() => {
      if (next === "ended" || next === "error") setTransportPlaying(false);
      if (next === "playing") started = true;
      options.observe(held, next);
      setStatus(next);
    });
    if (next === "ended" && held.follow) step(1);
    if (next === "error") setError(t("Cette vidéo ne peut pas être lue."));
  }
  function fail(held: VideoSelection, code?: number) {
    if (!valid(held)) return;
    if (!compatible() && !started && (code === 3 || code === 4)) {
      resumeAt = position() || undefined;
      batch(() => {
        setStatus("loading");
        setProgress(0);
        setPausedFrame(undefined);
        setCompatible(true);
      });
    } else observe(held, "error");
  }
  function updateTime(held: VideoSelection, node: HTMLVideoElement) {
    if (!valid(held)) return;
    if (Number.isFinite(node.duration) && node.duration > 0) {
      setDuration(node.duration);
      if (resumeAt !== undefined && node.readyState >= node.HAVE_METADATA) {
        const offset = resumeAt;
        resumeAt = undefined;
        node.currentTime = Math.min(offset, node.duration);
      }
    }
    if (resumeAt === undefined && seeking?.node !== node && Number.isFinite(node.currentTime))
      setPosition(node.paused ? (pauseCheckpoint ?? node.currentTime) : node.currentTime);
    if (source()?.liveFrames || node.paused || node.seeking || element !== node) return;
    const advance = Math.abs(node.currentTime - freezingAt);
    if (
      pausedFrame() &&
      advance > 0 &&
      (!node.requestVideoFrameCallback ||
        (advance >= 0.25 && node.readyState >= node.HAVE_FUTURE_DATA))
    ) {
      // WebKit can suppress presentation callbacks while the video layer is covered or offscreen.
      cancelPresentation();
      setPausedFrame(undefined);
    }
    if (!pausedFrame() && Math.abs(node.currentTime - lastSampleTime) >= 0.5) {
      lastSampleTime = node.currentTime;
      lastPicture = captureVideoFrame(node, lastPicture) ?? lastPicture;
    }
  }
  function freeze(held: VideoSelection, node: HTMLVideoElement) {
    if (source()?.liveFrames || !valid(held) || element !== node) return;
    cancelPresentation();
    const frame = captureVideoFrame(node, lastPicture) ?? lastPicture;
    if (frame) {
      lastPicture = frame;
      freezingAt = node.currentTime;
      setPausedFrame(frame);
    }
  }
  function cancelPresentation() {
    if (presentedFrame !== undefined) element?.cancelVideoFrameCallback(presentedFrame);
    presentedFrame = undefined;
  }
  function releaseOnPresentation(node: HTMLVideoElement) {
    if (!pausedFrame() || !node.requestVideoFrameCallback || presentedFrame !== undefined) return;
    presentedFrame = node.requestVideoFrameCallback(() => {
      presentedFrame = undefined;
      if (element === node && !node.paused) setPausedFrame(undefined);
    });
  }
  function pause() {
    requestedPaused = true;
    resumeIntent++;
    clearTimeout(firstFrame);
    firstFrame = undefined;
    setTransportPlaying(false);
    if (current()) setStatus("paused");
    if (seeking) {
      seeking.resume = false;
      setTransportPlaying(false);
    }
    const held = current();
    if (held && element && !element.paused) {
      setTransportPlaying(false);
      if (Number.isFinite(element.currentTime)) {
        pauseCheckpoint = element.currentTime;
        setPosition(element.currentTime);
      }
      freeze(held, element);
    }
    element?.pause();
  }
  function remember(value: number) {
    if (value > 0) audibleVolume = value;
    if (volume() !== value) {
      setVolume(value);
      options.rememberVolume(value);
    }
  }
  function changeVolume(value: number) {
    if (!element || !Number.isFinite(value) || value < 0 || value > 1) return;
    options.audio?.volume(value);
    element.volume = options.audio?.processing() ? 1 : value;
    element.muted = false;
    remember(value);
  }
  return {
    current,
    portable: () => !!options.audio?.portable?.(),
    launch,
    source,
    /** Display-only access; a TV mirror never attaches or controls this decoder. */
    element: () => element,
    pausedFrame,
    transportPlaying,
    status,
    compatible,
    progress,
    level: () => (options.audio?.portable?.() ? (options.audio.level?.() ?? 0) : level()),
    position,
    duration,
    error,
    volume,
    title: () => {
      const held = current();
      return held ? albumVideoTitle(held.video) : "";
    },
    start: (plan: Plan) => select(plan, true),
    stop,
    attach,
    retryPlain(held: VideoSelection) {
      if (options.audio?.portable?.()) return false;
      const media = source();
      if (!valid(held) || media?.held !== held || !media.meterable) return false;
      releaseCapture?.();
      releaseCapture = undefined;
      releaseMeter?.();
      releaseMeter = undefined;
      clearTimeout(firstFrame);
      element = undefined;
      setLevel(0);
      setSource({ ...media, meterable: false });
      return true;
    },
    observe,
    fail,
    updateTime,
    loadedFrame(held: VideoSelection, node: HTMLVideoElement) {
      updateTime(held, node);
      if (!requestedPaused && valid(held) && element === node && firstFrame !== undefined) resume();
    },
    settlePause(held: VideoSelection, node: HTMLVideoElement) {
      if (!valid(held) || seeking?.node === node || element !== node) return;
      const checkpoint = pauseCheckpoint;
      pauseCheckpoint = undefined;
      setTransportPlaying(!node.paused);
      if (!node.paused) return;
      if (
        checkpoint !== undefined &&
        !node.seeking &&
        Math.abs(node.currentTime - checkpoint) > 0.12
      ) {
        node.currentTime = checkpoint;
      }
      // The last frame drawn before pause is authoritative. WebKit can already have
      // emptied its presentation surface when it dispatches the pause event.
      if (!pausedFrame()) freeze(held, node);
    },
    seeked(held: VideoSelection, node: HTMLVideoElement) {
      if (!valid(held) || element !== node || node.seeking) return;
      const playAfterSeek = seeking?.node === node && seeking.resume;
      seeking = undefined;
      updateTime(held, node);
      if (playAfterSeek) {
        resume();
        return;
      }
      if (node.paused && (!pausedFrame() || Math.abs(node.currentTime - freezingAt) > 0.001))
        freeze(held, node);
    },
    canStep,
    step,
    resume,
    changeVolume,
    pause,
    syncTransport(held: VideoSelection, node: HTMLVideoElement) {
      if (!valid(held) || element !== node) return;
      if (requestedPaused) {
        node.pause();
        setTransportPlaying(false);
        return;
      }
      setTransportPlaying(!node.paused);
      if (!node.paused) releaseOnPresentation(node);
    },
    mute: () => changeVolume(volume() ? 0 : audibleVolume),
    toggle: () => {
      if (seeking ? !seeking.resume : element?.paused) resume();
      else pause();
    },
    seek(value: number) {
      if (!source() || duration() <= 0 || !Number.isFinite(value)) return;
      const target = Math.min(Math.max(0, value), duration());
      if (!element || element.readyState < element.HAVE_METADATA) {
        resumeAt = target;
        setPosition(target);
        return;
      }
      resumeAt = undefined;
      if (!element.seeking && Math.abs(element.currentTime - target) < 0.001) return;
      seeking = {
        node: element,
        resume: seeking?.resume ?? (firstFrame !== undefined || !element.paused),
      };
      clearTimeout(firstFrame);
      firstFrame = undefined;
      pauseCheckpoint = undefined;
      element.pause();
      element.currentTime = target;
      setPosition(target);
    },
    syncVolume(held: VideoSelection, node: HTMLVideoElement) {
      if (valid(held)) remember(node.muted ? 0 : node.volume);
    },
  };
}
