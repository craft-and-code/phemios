import { setMediaGain } from "../library/media-gain";
import type { RadioMedia } from "./playback";
/** One disposable radio voice. CORS refusal retries ordinary media once; HLS keeps its native path. */
export function browserRadioMedia(
  options: {
    audio?: () => HTMLAudioElement;
    context?: () => AudioContext;
    dsp?: {
      portable: () => boolean;
      proxy: (url: string) => Promise<{ url: string; release: () => void }>;
      captureElement: (node: HTMLMediaElement) => Promise<() => void>;
    };
  } = {},
): RadioMedia {
  const createAudio = options.audio ?? (() => new Audio());
  let playback = 0;
  let relay: { url: string; release: () => void } | undefined;
  let releaseCapture: (() => void) | undefined;
  let audio = createAudio(),
    context: AudioContext | undefined,
    analyser: AnalyserNode | undefined,
    source: MediaElementAudioSourceNode | undefined,
    output: GainNode | undefined,
    released = false,
    graphAudible = false,
    rampScheduled = false,
    buffering = false,
    fade: { start: number; duration: number; level: number } | undefined,
    plain = false,
    played = false,
    url = "",
    level = 0.5;
  let playing = () => {},
    waiting = () => {},
    failure = () => {},
    inactive = () => {};
  audio.preload = "none";
  function clearAudio() {
    audio.onplaying = audio.onwaiting = audio.onerror = audio.onpause = audio.onended = null;
    audio.ontimeupdate = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  // A station can redirect to native HLS: WebKit may play it while its analyser stays silent.
  // Keep the element in control until this voice delivers real samples to Web Audio.
  const probe = new Float32Array(256);
  function applyGain() {
    if (analyser && output && !graphAudible && context?.state === "running") {
      analyser.getFloatTimeDomainData(probe);
      graphAudible = probe.some((sample) => sample !== 0);
    }
    if (graphAudible && output) {
      output.gain.value = level;
      if (audio.muted || audio.volume !== 1) setMediaGain(audio, 1);
    } else {
      setMediaGain(audio, level);
      // Some media elements ignore fractional gain. Keep the graph effective on those hosts.
      if (output) output.gain.value = audio.volume === level ? 1 : level;
    }
  }
  function playedMs() {
    const ranges = audio.played;
    let seconds = 0;
    for (let i = 0; i < ranges.length; i++) seconds += ranges.end(i) - ranges.start(i);
    return seconds * 1000;
  }
  function cancelRamp() {
    if (rampScheduled) output?.gain.cancelScheduledValues(0);
    rampScheduled = false;
  }
  function updateFade() {
    if (!fade) return;
    const remaining = Math.max(0, fade.duration - Math.max(0, playedMs() - fade.start));
    level = (fade.level * remaining) / fade.duration;
    if (rampScheduled) return;
    applyGain();
    if (graphAudible && output && context?.state === "running" && !buffering && remaining > 0) {
      const now = context.currentTime;
      output.gain.setValueAtTime(level, now);
      output.gain.linearRampToValueAtTime(0, now + remaining / 1000);
      rampScheduled = true;
    }
  }
  function tap() {
    if (released || !played) return;
    // Never reroute a non-CORS or HLS element through Web Audio: it can silence otherwise valid media.
    if (!plain && !source && context?.state === "running") {
      try {
        analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        output = context.createGain();
        source = context.createMediaElementSource(audio);
        source.connect(output);
        output.connect(context.destination);
        source.connect(analyser);
        applyGain();
      } catch {
        // A refused optional graph must leave the original radio playback available.
        if (source && context) {
          source.disconnect();
          source.connect(context.destination);
          setMediaGain(audio, level);
        }
        output?.disconnect();
        analyser?.disconnect();
        output = undefined;
        analyser = undefined;
      }
    }
  }
  function prepare() {
    if (options.dsp?.portable()) return;
    if (released) return;
    if (!plain && !context) {
      try {
        context = (options.context ?? (() => new AudioContext()))();
        const held = context;
        void held.resume().then(
          () => {
            if (held === context) tap();
          },
          () => {},
        );
      } catch {
        /* Optional measurement never refuses media playback. */
      }
    }
  }
  function bind() {
    audio.ontimeupdate = updateFade;
    audio.onplaying = () => {
      if (released) return;
      played = true;
      buffering = false;
      tap();
      updateFade();
      playing();
    };
    audio.onwaiting = () => {
      if (released) return;
      buffering = true;
      cancelRamp();
      updateFade();
      waiting();
    };
    audio.onerror = () => {
      if (!released && (plain || played)) failure();
    };
    audio.onpause = audio.onended = () => {
      if (!released) inactive();
    };
  }
  bind();
  return {
    prepare,
    playedMs,
    source(value, direct = false) {
      playback++;
      releaseCapture?.();
      releaseCapture = undefined;
      relay?.release();
      relay = undefined;
      url = value;
      // Alarm URLs may redirect to HLS. Keep their gain on the audible system player.
      plain = !!options.dsp?.portable() || direct || /\.m3u8(?:$|[?#])/i.test(value);
      if (plain && context && !source) {
        void context.close().catch(() => {});
        context = undefined;
      }
      audio.crossOrigin = options.dsp?.portable() ? "anonymous" : plain ? null : "anonymous";
      audio.src = value;
    },
    fadeVolume(value, remainingMs) {
      if (remainingMs > 0) {
        fade ??= { start: playedMs(), duration: remainingMs, level: value };
        updateFade();
      } else {
        fade = undefined;
        cancelRamp();
        level = 0;
        applyGain();
      }
    },
    volume(value) {
      fade = undefined;
      cancelRamp();
      level = value;
      applyGain();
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
      } catch (error) {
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
            (error instanceof Error && error.name === "NotSupportedError")
          )
        )
          throw error;
        clearAudio();
        plain = true;
        if (context) void context.close().catch(() => {});
        context = undefined;
        audio = createAudio();
        audio.preload = "none";
        setMediaGain(audio, level);
        bind();
        audio.src = url;
        await audio.play();
      }
    },
    callbacks(onPlaying, onWaiting, onFailure, onInactive) {
      playing = onPlaying;
      waiting = onWaiting;
      failure = onFailure;
      inactive = onInactive ?? (() => {});
    },
    sample(target) {
      target.fill(0);
      if (released || !source || !analyser || context?.state !== "running") return false;
      analyser.getFloatTimeDomainData(target);
      return true;
    },
    release() {
      playback++;
      relay?.release();
      relay = undefined;
      releaseCapture?.();
      releaseCapture = undefined;
      if (released) return;
      released = true;
      clearAudio();
      source?.disconnect();
      analyser?.disconnect();
      output?.disconnect();
      if (context && context.state !== "closed") void context.close().catch(() => {});
      context = undefined;
      source = undefined;
      analyser = undefined;
      output = undefined;
    },
  };
}
