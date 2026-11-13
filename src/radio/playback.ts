import { mediaGainFade } from "../library/sleep-fade";
import type { ExternalParentalMedia } from "../library/parental-access";
import type { SourceId } from "../library/sources";
import { browserRadioMedia } from "./browser-media";
export { browserRadioMedia } from "./browser-media";
import { t } from "../i18n";
import { createSignal, onCleanup } from "solid-js";
import { parseResolved, type Station } from "./directory";
export interface RadioMedia {
  /** Prepare a silent optional measurement context while explicit user activation is available. */
  prepare?: () => void;
  /** Pre-output samples from this radio only; false means no readable signal. */
  sample?: (target: Float32Array<ArrayBuffer>) => boolean;
  source: (url: string) => void;
  volume: (value: number) => void;
  play: () => Promise<void>;
  release: () => void;
  callbacks: (
    playing: () => void,
    waiting: () => void,
    failure: () => void,
    inactive?: () => void,
  ) => void;
}
/** The mixed queue supplies the originating source and retires this visit when replaced. */
type QueuedVisit = {
  source: SourceId;
  current: () => boolean;
  resume: () => Promise<boolean>;
};
/** Latest explicit selection owns the media; captured authorization binds its owner before preparation.
 * Admission remains immediately before play. Disposal closes media permanently; uninterrupted stalls share one deadline.
 */
export function createRadioPlayback(
  resolve: (uuid: string) => Promise<unknown>,
  beforePlay: () => Promise<void>,
  createMedia = browserRadioMedia,
  initialVolume?: () => number | Promise<number>,
  authorize?:
    | ((media: ExternalParentalMedia) => Promise<void>)
    | { capture: (origin?: SourceId) => (media: ExternalParentalMedia) => Promise<void> },
  rememberVolume?: (value: number) => void,
  unmutedVolume?: () => number,
) {
  const [station, setStation] = createSignal<Station>(),
    [status, setStatus] = createSignal<"idle" | "connecting" | "playing" | "paused" | "error">(
      "idle",
    ),
    [error, setError] = createSignal(""),
    [volume, setVolume] = createSignal(0.5),
    [revision, setRevision] = createSignal(0);
  let alive = true,
    media: RadioMedia | undefined,
    queuedVisit: QueuedVisit | undefined,
    epoch = 0,
    audible = 0.5,
    volumeRevision = 0,
    inheritingVolume = false,
    stall: ReturnType<typeof setTimeout> | undefined,
    intro: AbortController | undefined,
    wakeLevel = 1,
    sleepLevel = 1;
  const applyVolume = () => media?.volume(volume() * wakeLevel * sleepLevel);
  function release() {
    epoch++;
    intro?.abort();
    intro = undefined;
    clearTimeout(stall);
    stall = undefined;
    media?.release();
    media = undefined;
  }
  function stop() {
    queuedVisit = undefined;
    sleepLevel = 1;
    setRevision((value) => value + 1);
    release();
    setStation(undefined);
    setStatus("idle");
    setError("");
  }
  const sleepGain = (factor: number) => {
    sleepLevel = Math.max(0, Math.min(1, factor));
    applyVolume();
  };
  function pause() {
    sleepLevel = 1;
    if (!station()) return;
    setRevision((value) => value + 1);
    release();
    setStatus("paused");
  }
  async function start(selected: Station, visit?: QueuedVisit, fadeIn = false) {
    if (!alive || (visit && !visit.current())) return;
    queuedVisit = visit;
    sleepLevel = 1;
    wakeLevel = fadeIn ? 0 : 1;
    setRevision((value) => value + 1);
    const inheritVolume = status() === "idle" || volumeRevision === 0 || inheritingVolume,
      volumeTicket = volumeRevision;
    inheritingVolume = inheritVolume && !!initialVolume;
    release();
    const held = epoch;
    setStation(selected);
    setStatus("connecting");
    setError("");
    try {
      const admit = typeof authorize === "function" ? authorize : authorize?.capture(visit?.source);
      const audio = createMedia();
      media = audio;
      audio.prepare?.();
      await beforePlay();
      if (held !== epoch) return;
      if (inheritVolume && initialVolume) {
        const initial = initialVolume();
        const value = typeof initial === "number" ? initial : await initial;
        if (held !== epoch || !alive) return;
        if (volumeTicket === volumeRevision) changeVolume(value, false);
      }
      const url = parseResolved(await resolve(selected.uuid), selected.uuid);
      if (held !== epoch) return;
      const watch = () => {
        if (stall !== undefined) return;
        stall = setTimeout(() => {
          if (held !== epoch) return;
          release();
          setStatus("error");
          setError(
            t("La station ne transmet plus de son. Réessayez ou choisissez une autre station."),
          );
        }, 20000);
      };
      watch();
      // Count playback time only. A live stream may buffer again just after its first frames.
      let playedMs = 0;
      let playingSince: number | undefined;
      const playbackClock = () =>
        playedMs + (playingSince === undefined ? 0 : performance.now() - playingSince);
      audio.callbacks(
        () => {
          if (held === epoch) {
            clearTimeout(stall);
            stall = undefined;
            setStatus("playing");
            playingSince ??= performance.now();
            if (wakeLevel < 1 && !intro) {
              const controller = (intro = new AbortController());
              const identity = volumeRevision;
              void mediaGainFade(
                10000,
                controller.signal,
                {
                  current: () => held === epoch && identity === volumeRevision,
                  gain: (factor) => {
                    wakeLevel = factor;
                    applyVolume();
                  },
                },
                true,
                playbackClock,
              ).catch(() => {});
            }
          }
        },
        () => {
          if (held === epoch) {
            playedMs = playbackClock();
            playingSince = undefined;
            setStatus("connecting");
            watch();
          }
        },
        () => {
          if (held !== epoch) return;
          release();
          setStatus("error");
          setError(
            t(
              "Flux radio interrompu ou format non pris en charge. Réessayez ou choisissez une autre station.",
            ),
          );
        },
        () => {
          if (held === epoch && alive) pause();
        },
      );
      applyVolume();
      audio.source(url);
      if (admit) await admit({ kind: "radio" });
      if (held !== epoch || !alive) return;
      if (visit && !visit.current()) return stop();
      await audio.play();
    } catch (failure) {
      if (held !== epoch) return;
      release();
      setStatus("error");
      setError(
        failure instanceof Error
          ? failure.name === "NotSupportedError"
            ? t(
                "Ce flux est bloqué ou son format n’est pas pris en charge par le lecteur système. Essayez un flux HTTPS.",
              )
            : failure.name === "NotAllowedError"
              ? t(
                  "Le lecteur système a refusé de démarrer ce flux. Relancez l’écoute explicitement.",
                )
              : failure.name === "AbortError"
                ? t(
                    "Le lecteur système a interrompu le démarrage de cette radio. Réessayez ou choisissez une autre station.",
                  )
                : failure.message
          : t("Lecture radio impossible."),
      );
    }
  }
  function changeVolume(value: number, remember = true) {
    if (!Number.isFinite(value) || value < 0 || value > 1) return;
    if (remember) {
      intro?.abort();
      wakeLevel = 1;
      sleepLevel = 1;
    }
    volumeRevision++;
    inheritingVolume = false;
    setVolume(value);
    applyVolume();
    if (value > 0) audible = value;
    if (remember) rememberVolume?.(value);
  }
  onCleanup(() => {
    alive = false;
    stop();
  });
  return {
    sleepGain,
    sleepIdentity: () => `${revision()}:${volumeRevision}`,
    station,
    sample(target: Float32Array<ArrayBuffer>) {
      target.fill(0);
      return status() === "playing" && !!media?.sample?.(target);
    },
    status,
    revision,
    error,
    volume,
    start,
    stop,
    pause,
    resume: async () => {
      const selected = station();
      if (queuedVisit) {
        if (queuedVisit.current()) await queuedVisit.resume();
        else stop();
      } else if (selected) await start(selected);
    },
    changeVolume,
    mute: () => changeVolume(volume() === 0 ? (unmutedVolume?.() ?? audible) : 0),
  };
}
