import type { JSX } from "solid-js";
import { PlayingBarsView } from "./PlayingBarsView";
import { Show } from "solid-js";
import { StationLogo } from "./StationLogo";
import { PlayButton } from "../../packages/ui/PlayButton";
import { Feedback } from "./Feedback";
import { PlayerTransport } from "./PlayerTransport";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { PlaybackViewLink } from "./PlaybackViewLink";
import { PlayerAudioSettings } from "./PlayerAudioSettings";
/** Presentation-only radio footer; callbacks belong to the active transport owner. */
export function RadioPlayerBarView(props: {
  station: { uuid: string; name: string; country: string; image?: string } | undefined;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
  status: "idle" | "connecting" | "playing" | "paused" | "error";
  level?: number;
  error: string;
  volume: number;
  audioStatus?: () => JSX.Element;
  playbackView?: boolean;
  onNext?: (() => void) | undefined;
  onPrevious?: (() => void) | undefined;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onMute: () => void;
  onVolume: (value: number) => void;
}) {
  const status = () =>
    ({
      idle: t("Arrêtée"),
      connecting: t("Connexion du direct…"),
      playing: t("En direct"),
      paused: t("En pause"),
      error: t("Flux interrompu"),
    })[props.status];
  return (
    <footer class="player-bar radio-player" aria-label={t("Lecture radio")}>
      <div class="now-playing">
        <a class="idle-cover" href="#/radio" aria-label={t("Ouvrir Radio")}>
          <Show when={props.station} fallback={<Icon name="radio" />}>
            {(station) => (
              <StationLogo uuid={station().uuid} image={station().image} load={props.loadLogo} />
            )}
          </Show>
        </a>
        <span>
          <span class="playing-title-line">
            <strong>
              <PlayingBarsView
                reference={props.station?.uuid ?? ""}
                playing={props.status === "playing"}
                level={props.level ?? 0}
              />
              <span class="playing-title-placeholder">{props.station?.name}</span>
            </strong>
          </span>
          <small>
            {props.station?.country} · {status()}
          </small>
        </span>
      </div>
      <Feedback
        error
        class="playback-feedback"
        message={props.error}
        durationMs={5000}
        pauseOnInteraction={false}
      />
      <PlayerTransport
        controls={
          <>
            <Show when={props.onPrevious}>
              <button class="icon-button" aria-label={t("Précédent")} onClick={props.onPrevious}>
                <Icon name="previous" />
              </button>
            </Show>
            <div class="play-control">
              <PlayButton
                class="play-button"
                label={
                  props.status === "playing"
                    ? t("Mettre la radio en pause")
                    : t("Reprendre la radio en direct")
                }
                disabled={props.status === "connecting"}
                onClick={() => (props.status === "playing" ? props.onPause() : props.onResume())}
                state={props.status === "playing" ? "pause" : "play"}
              />
              <button
                class="icon-button transport-stop"
                aria-label={t("Arrêter la radio")}
                onClick={props.onStop}
              >
                <Icon name="stop" />
              </button>
            </div>
            <Show when={props.onNext}>
              <button class="icon-button" aria-label={t("Suivant")} onClick={props.onNext}>
                <Icon name="next" />
              </button>
            </Show>
          </>
        }
        timeline={<small class="radio-live">{t("DIRECT · RADIO INTERNET")}</small>}
      />
      <div class="player-options">
        <PlaybackViewLink
          available={
            !!props.playbackView || ["playing", "paused", "connecting"].includes(props.status)
          }
          current={!!props.playbackView}
          playing={props.status === "playing"}
        />
        <PlayerAudioSettings disabled status={props.audioStatus} />
        <button
          class="speaker-button"
          aria-label={
            props.volume === 0 ? t("Rétablir le son de la radio") : t("Couper le son de la radio")
          }
          aria-pressed={props.volume === 0}
          onClick={props.onMute}
        >
          <Icon name={props.volume === 0 ? "muted" : "volume"} />
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label={t("Volume de la radio")}
          value={props.volume}
          onInput={(e) => props.onVolume(Number(e.currentTarget.value))}
        />
      </div>
    </footer>
  );
}
