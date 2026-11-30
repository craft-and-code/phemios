import { mediaGainFade } from "../library/sleep-fade";
import type { ExternalParentalMedia } from "../library/parental-access";
import type { SourceId } from "../library/sources";
import { browserRadioMedia } from "./browser-media";
export { browserRadioMedia } from "./browser-media";
import { t } from "../i18n";
import { batch, createSignal, onCleanup } from "solid-js";
import { parseResolved, type Station } from "./directory";
export interface RadioMedia {
  /** Prepare a silent optional measurement context while explicit user activation is available. */
  prepare?: () => void;
  /** Pre-output samples from this radio only; false means no readable signal. */
  sample?: (target: Float32Array<ArrayBuffer>) => boolean;
  /** Elapsed decoded playback, excluding buffering and gaps on the stream timeline. */
  playedMs: () => number;
  source: (url: string, direct?: boolean) => void;
  volume: (value: number) => void;
  /** Schedule the remaining sleep ramp on the audible output when supported. */
  fadeVolume?: (value: number, remainingMs: number) => void;
  /** Revalidate the play attempt after asynchronous output admission. */
  play: (current?: () => boolean) => Promise<void>;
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
  resolve: (uuid: string, fresh?: boolean) => Promise<unknown>,
  beforePlay: (current: () => boolean) => Promise<void>,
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
    release();
    batch(() => {
      setRevision((value) => value + 1);
      setStation(undefined);
      setStatus("idle");
      setError("");
    });
  }
  const sleepGain = (factor: number, remainingMs?: number) => {
    sleepLevel = Math.max(0, Math.min(1, factor));
    if (remainingMs !== undefined && media?.fadeVolume && wakeLevel === 1)
      media.fadeVolume(volume() * sleepLevel, remainingMs);
    else applyVolume();
  };
  function pause() {
    sleepLevel = 1;
    if (!station()) return;
    release();
    batch(() => {
      setRevision((value) => value + 1);
      setStatus("paused");
    });
  }
  async function start(selected: Station, visit?: QueuedVisit, fadeIn = false) {
    if (!alive || (visit && !visit.current())) return;
    const retry = status() === "error" && station()?.uuid === selected.uuid;
    queuedVisit = visit;
    sleepLevel = 1;
    wakeLevel = fadeIn ? 0 : 1;
    const inheritVolume = status() === "idle" || volumeRevision === 0 || inheritingVolume,
      volumeTicket = volumeRevision;
    inheritingVolume = inheritVolume && !!initialVolume;
    release();
    const held = epoch;
    batch(() => {
      setRevision((value) => value + 1);
      setStation(selected);
      setStatus("connecting");
      setError("");
    });
    try {
      const admit = typeof authorize === "function" ? authorize : authorize?.capture(visit?.source);
      const audio = createMedia();
      media = audio;
      if (!fadeIn) audio.prepare?.();
      await beforePlay(() => alive && held === epoch && (!visit || visit.current()));
      if (held !== epoch) return;
      // The directory lookup and a pending volume write do not depend on each other.
      const [initial, resolved] = await Promise.all([
        inheritVolume && initialVolume ? initialVolume() : undefined,
        retry ? resolve(selected.uuid, true) : resolve(selected.uuid),
      ]);
      if (held !== epoch || !alive) return;
      if (initial !== undefined && volumeTicket === volumeRevision) changeVolume(initial, false);
      const url = parseResolved(resolved, selected.uuid);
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
      audio.callbacks(
        () => {
          if (held === epoch) {
            clearTimeout(stall);
            stall = undefined;
            setStatus("playing");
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
                audio.playedMs,
              ).catch(() => {});
            }
          }
        },
        () => {
          if (held === epoch) {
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
      audio.source(url, fadeIn);
      if (admit) await admit({ kind: "radio" });
      if (held !== epoch || !alive) return;
      if (visit && !visit.current()) return stop();
      await audio.play(() => alive && held === epoch && (!visit || visit.current()));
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
    playedMs: () => media?.playedMs() ?? 0,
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
