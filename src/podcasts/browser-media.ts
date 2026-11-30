import { setMediaGain } from "../library/media-gain";
import type { PodcastMedia } from "./playback";
/** Finite media keeps its clock on pause. Optional CORS metering falls back to ordinary playback. */
export function browserPodcastMedia(
  options: {
    audio?: () => HTMLAudioElement;
    context?: () => AudioContext;
    dsp?: {
      portable: () => boolean;
      proxy: (url: string) => Promise<{ url: string; release: () => void }>;
      captureElement: (node: HTMLMediaElement) => Promise<() => void>;
    };
  } = {},
): PodcastMedia {
  const createAudio = options.audio ?? (() => new Audio());
  let playback = 0;
  let relay: { url: string; release: () => void } | undefined;
  let releaseCapture: (() => void) | undefined;
  let audio = createAudio(),
    context: AudioContext | undefined,
    source: MediaElementAudioSourceNode | undefined,
    analyser: AnalyserNode | undefined;
  let pendingSeek: number | undefined,
    url = "",
    level = 1,
    plain = false,
    played = false,
    released = false;
  let change: Parameters<PodcastMedia["callbacks"]>[0] = () => {};
  let time: Parameters<PodcastMedia["callbacks"]>[1] = () => {};
  const clear = () => {
    audio.onplaying = audio.onpause = audio.onwaiting = audio.onended = audio.onerror = null;
    audio.ontimeupdate = audio.onloadedmetadata = audio.onseeking = audio.onseeked = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };
  const closeTap = () => {
    source?.disconnect();
    analyser?.disconnect();
    if (context && context.state !== "closed") void context.close().catch(() => {});
    context = undefined;
    source = undefined;
    analyser = undefined;
  };
  function tap() {
    if (released || plain || !played || source || context?.state !== "running") return;
    try {
      const held = context;
      source = held.createMediaElementSource(audio);
      source.connect(held.destination);
      analyser = held.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
    } catch {
      // An unavailable optional analyser must leave the audible element connected.
      analyser?.disconnect();
      analyser = undefined;
    }
  }
  function prepare() {
    if (options.dsp?.portable()) return;
    if (plain || released) return;
    try {
      context ??= (options.context ?? (() => new AudioContext()))();
      const held = context;
      void held.resume().then(
        () => {
          if (held === context) tap();
        },
        () => {},
      );
    } catch {
      /* Ordinary media does not require Web Audio. */
    }
  }
  function bind() {
    audio.preload = "metadata";
    audio.onplaying = () => {
      played = true;
      tap();
      change("playing");
    };
    audio.onpause = () => {
      if (!audio.ended) change("paused");
    };
    audio.onwaiting = audio.onseeking = () => change("connecting");
    audio.onseeked = () => {
      if (audio.seeking) return;
      time(audio.currentTime, audio.duration, true);
      if (!audio.paused) change(audio.readyState >= 3 ? "playing" : "connecting");
    };
    audio.onended = () => change("ended");
    // A pre-play CORS failure is retried in play(), without publishing a false terminal error.
    audio.onerror = () => {
      if (plain || played) change("error");
    };
    const update = () => {
      if (!audio.seeking) time(audio.currentTime, audio.duration);
    };
    audio.ontimeupdate = update;
    audio.onloadedmetadata = () => {
      try {
        if (pendingSeek !== undefined) {
          audio.currentTime = pendingSeek;
          pendingSeek = undefined;
        }
        update();
      } catch {
        change("error");
      }
    };
  }
  bind();
  return {
    clock: () => [audio.currentTime, audio.duration],
    played: () =>
      Array.from(
        { length: audio.played.length },
        (_, i) => [audio.played.start(i), audio.played.end(i)] as const,
      ),
    source: (value) => {
      pendingSeek = undefined;
      playback++;
      releaseCapture?.();
      releaseCapture = undefined;
      relay?.release();
      relay = undefined;
      url = value;
      plain = !!options.dsp?.portable() || /\.m3u8(?:$|[?#])/i.test(value);
      audio.crossOrigin = options.dsp?.portable() ? "anonymous" : plain ? null : "anonymous";
      if (options.dsp?.portable()) {
        audio.removeAttribute("src");
        audio.load();
      } else audio.src = value;
    },
    async play(current = () => true) {
      if (released || !current()) return;
      const ticket = ++playback;
      prepare();
      if (options.dsp?.portable()) {
        if (!relay) {
          const opened = await options.dsp.proxy(url);
          if (released || ticket !== playback || !current()) {
            opened.release();
            return;
          }
          relay = opened;
          audio.crossOrigin = "anonymous";
          audio.src = opened.url;
        }
        if (ticket !== playback || !current()) return;
        const detach = await options.dsp.captureElement(audio);
        if (released || ticket !== playback || !current()) {
          detach();
          return;
        }
        releaseCapture = detach;
      }

      try {
        await audio.play();
      } catch (failure) {
        if (
          released ||
          ticket !== playback ||
          !current() ||
          options.dsp?.portable() ||
          plain ||
          played ||
          !(
            audio.error?.code === 2 ||
            audio.error?.code === 4 ||
            (failure instanceof Error && failure.name === "NotSupportedError")
          )
        )
          throw failure;
        const position = pendingSeek ?? audio.currentTime;
        clear();
        closeTap();
        plain = true;
        audio = createAudio();
        bind();
        pendingSeek = position;
        setMediaGain(audio, level);
        audio.src = url;
        await audio.play();
      }
    },
    pause: () => {
      playback++;
      audio.pause();
    },
    volume: (n) => {
      level = n;
      setMediaGain(audio, n);
    },
    seek: (n) => {
      if (audio.readyState >= 1) audio.currentTime = n;
      else pendingSeek = n;
    },
    sample(target) {
      target.fill(0);
      if (
        released ||
        !analyser ||
        context?.state !== "running" ||
        audio.paused ||
        audio.seeking ||
        audio.ended
      )
        return false;
      analyser.getFloatTimeDomainData(target);
      return true;
    },
    release: () => {
      if (released) return;
      released = true;
      playback++;
      relay?.release();
      relay = undefined;
      releaseCapture?.();
      releaseCapture = undefined;
      clear();
      closeTap();
    },
    callbacks: (onChange, onTime) => {
      change = onChange;
      time = onTime;
    },
  };
}
