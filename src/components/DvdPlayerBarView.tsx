import { PlayerAudioSettings } from "./PlayerAudioSettings";
import type { JSX } from "solid-js";
import { isBluray, type DvdMedia } from "../dvd/model";
import "./DvdContent.css";
import { MediaSeekTimeline } from "./MediaSeekTimeline";
import { PlayerTransport } from "./PlayerTransport";
import { PlayButton } from "../../packages/ui";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** DVD footer presentation, independent from accounts and native IPC. */
export function DvdPlayerBarView(props: {
  audioStatus?: (() => JSX.Element) | undefined;
  media: DvdMedia | undefined;
  source: string | undefined;
  busy: boolean;
  error: string;
  volume: number;
  unmutedVolume: number;
  onPause: () => unknown;
  onResume: () => unknown;
  onStop: () => unknown;
  onSeek: (position: number) => unknown;
  onVolume: (volume: number) => unknown;
}) {
  const media = () => props.media;
  const bluray = () => isBluray(props.media);
  const playing = () => props.media?.status === "playing";
  return (
    <footer class="player-bar" aria-label={bluray() ? t("Lecture Blu-ray") : t("Lecture DVD")}>
      <div class="now-playing">
        <a
          class="idle-cover"
          href="#/cd"
          aria-label={bluray() ? t("Ouvrir le Blu-ray") : t("Ouvrir le DVD")}
        >
          <Icon name="video" />
        </a>
        <span>
          <strong>{media()?.name}</strong>
          <small>
            {bluray() ? "Blu-ray" : t("DVD vidéo")} · {playing() ? t("Lecture") : t("En pause")}
          </small>
        </span>
      </div>
      <Feedback error persistent class="playback-feedback" message={props.error} />
      <PlayerTransport
        controls={
          <div class="play-control">
            <PlayButton
              class="play-button"
              disabled={props.busy}
              state={playing() ? "pause" : "play"}
              label={
                playing()
                  ? t("Mettre en pause")
                  : bluray()
                    ? t("Reprendre le Blu-ray")
                    : t("Reprendre le DVD")
              }
              onClick={() => void (playing() ? props.onPause() : props.onResume())}
            />
            <button
              type="button"
              class="icon-button transport-stop"
              disabled={props.busy}
              aria-label={bluray() ? t("Arrêter le Blu-ray") : t("Arrêter le DVD")}
              onClick={() => void props.onStop()}
            >
              <Icon name="stop" />
            </button>
          </div>
        }
        timeline={
          <MediaSeekTimeline
            media={props.source}
            label={bluray() ? t("Position dans le Blu-ray") : t("Position dans le DVD")}
            position={(media()?.positionMs ?? 0) / 1000}
            duration={(media()?.durationMs ?? 0) / 1000}
            step={1}
            disabled={props.busy}
            onSeek={(seconds) => props.onSeek(Math.round(seconds * 1000))}
          />
        }
      />
      <div class="player-options">
        <PlayerAudioSettings disabled status={props.audioStatus} />
        <button
          type="button"
          class="speaker-button"
          aria-label={props.volume === 0 ? t("Rétablir le son") : t("Couper le son")}
          aria-pressed={props.volume === 0}
          onClick={() => void props.onVolume(props.volume === 0 ? props.unmutedVolume : 0)}
        >
          <Icon name={props.volume === 0 ? "muted" : "volume"} />
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label={bluray() ? t("Volume du Blu-ray") : t("Volume du DVD")}
          value={props.volume}
          onInput={(e) => void props.onVolume(Number(e.currentTarget.value))}
        />
      </div>
    </footer>
  );
}
