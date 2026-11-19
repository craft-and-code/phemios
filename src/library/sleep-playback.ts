import { createMemo, createSignal, onMount } from "solid-js";
import { createSleepTimer, type SleepTarget } from "./sleep-timer";
import { mediaSleepTarget } from "./sleep-fade";
import { getRuntimeInfo, isNative, playbackControl } from "../platform/desktop";
import type { createPlayback } from "./playback";
import type { createRadioPlayback } from "../radio/playback";
import type { createPodcastPlayback } from "../podcasts/playback";
import { t } from "../i18n";
/** One active voice is captured at expiry; newer voices and user volume/transport choices retire its fade. */
export function createPlaybackSleepTimer(options: {
  identity: () => unknown;
  player: ReturnType<typeof createPlayback>;
  radio: ReturnType<typeof createRadioPlayback>;
  podcast: ReturnType<typeof createPodcastPlayback>;
}) {
  const { player, radio, podcast } = options;
  const [nativeFade, setNativeFade] = createSignal(false);
  onMount(() => {
    if (isNative())
      void getRuntimeInfo().then(
        (info) => setNativeFade(info.capabilities?.includes("native_sleep_fade") ?? false),
        () => {},
      );
  });
  const unavailable = () => {
    if (
      radio.status() === "playing" ||
      podcast.status() === "playing" ||
      player.state().status !== "playing"
    )
      return "";
    if (
      ["dop", "integer"].includes(player.state().transport ?? "pcm") ||
      player.state().device === "@hqplayer"
    )
      return t("Le fondu de minuterie nécessite une sortie avec volume logiciel.");
    if (!isNative()) return t("La minuterie musicale nécessite la lecture native PCM.");
    return nativeFade()
      ? ""
      : t("Reconstruisez Phémios pour activer le fondu natif de la minuterie.");
  };
  function target(): SleepTarget | undefined {
    if (radio.status() === "playing" || (radio.status() === "connecting" && radio.playedMs() > 0)) {
      const identity = radio.sleepIdentity();
      return mediaSleepTarget({
        current: () =>
          radio.sleepIdentity() === identity && ["playing", "connecting"].includes(radio.status()),
        playedMs: radio.playedMs,
        gain: radio.sleepGain,
        pause: radio.pause,
      });
    }
    if (podcast.status() === "playing") {
      const identity = podcast.sleepIdentity();
      return mediaSleepTarget({
        current: () => podcast.sleepIdentity() === identity && podcast.status() === "playing",
        gain: podcast.sleepGain,
        pause: podcast.pause,
      });
    }
    if (player.state().status !== "playing") return;
    const reason = unavailable();
    if (reason) throw new Error(reason);
    return nativeSleepTarget(player);
  }

  const identity = createMemo(options.identity);
  return createSleepTimer({ identity, unavailable, target });
}

/** Native tokens cancel the exact envelope even while ordinary UI transport actions are busy. */
export function nativeSleepTarget(
  player: Pick<ReturnType<typeof createPlayback>, "state" | "action" | "error">,
): SleepTarget {
  const queue = player.state().queue_id;
  return {
    fade: async (_duration, signal) => {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (!(await player.action("sleep_fade", 10000)))
        throw new Error(player.error() || t("Le fondu de minuterie n’a pas pu démarrer."));
      const token = player.state().sleep_token,
        deadline = performance.now() + 15000;
      let paused = false;
      try {
        while (true) {
          const state = player.state();
          if (signal.aborted || state.queue_id !== queue || state.sleep_token !== token)
            throw new DOMException("Cancelled", "AbortError");
          if (state.status === "paused") {
            paused = true;
            return;
          }
          if (!state.sleep_fading || state.status !== "playing")
            throw new DOMException("Cancelled", "AbortError");
          if (performance.now() > deadline)
            throw new Error(t("La mise en pause après le fondu n’a pas été confirmée."));
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      } finally {
        if (!paused && token !== undefined && player.state().queue_id === queue)
          await playbackControl("sleep_cancel", token);
      }
    },
  };
}
