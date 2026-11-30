import type { JSX } from "solid-js";
import { PlayingBarsView } from "./PlayingBarsView";
import { createMediaLevel } from "../library/media-level";
import { MediaSeekTimeline } from "./MediaSeekTimeline";
import { PlayButton } from "../../packages/ui";
import { PlayerTransport } from "./PlayerTransport";
import type { createPodcastPlayback } from "../podcasts/playback";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { PlaybackViewLink } from "./PlaybackViewLink";
import { PlayerAudioSettings } from "./PlayerAudioSettings";
import { PodcastArtwork } from "./PodcastGallery";
/** Finite podcast transport shares the footer axis, volume and attached Stop shape. */
export function PodcastPlayerBarView(props: {
  player: ReturnType<typeof createPodcastPlayback>;
  audioStatus?: () => JSX.Element;
  playbackView: boolean;
}) {
  const player = props.player;
  const level = createMediaLevel(
    () =>
      player.status() === "playing"
        ? `${player.podcast()?.url}/${player.episode()?.id}`
        : undefined,
    player.sample,
  );
  const status = () =>
    ({
      idle: t("Arrêtée"),
      connecting: t("Chargement du podcast…"),
      playing: t("Lecture"),
      paused: t("En pause"),
      ended: t("Fin de l’épisode"),
      error: t("Lecture interrompue"),
    })[player.status()];
  return (
    <footer class="player-bar podcast-player" aria-label={t("Lecture podcast")}>
      <div class="now-playing">
        <a class="idle-cover" href="#/podcasts" aria-label={t("Ouvrir Podcasts")}>
          <PodcastArtwork image={player.podcast()?.image} />
        </a>
        <span>
          <span class="playing-title-line">
            <strong>
              <PlayingBarsView
                reference={player.episode()?.url ?? ""}
                playing={player.status() === "playing"}
                level={level()}
              />
              <span class="playing-title-placeholder">{player.episode()?.title}</span>
            </strong>
          </span>
          <small>
            {player.podcast()?.title} · {status()}
          </small>
          <small class="playback-error" role="alert" title={player.error()}>
            {player.error()}
          </small>
        </span>
      </div>
      <PlayerTransport
        controls={
          <>
            <div class="play-control">
              <PlayButton
                class="play-button"
                label={
                  player.status() === "playing" ? t("Mettre en pause") : t("Reprendre l’épisode")
                }
                disabled={player.status() === "connecting"}
                onClick={() =>
                  void (player.status() === "playing" ? player.pause() : player.resume())
                }
                state={player.status() === "playing" ? "pause" : "play"}
              />
              <button
                class="icon-button transport-stop"
                aria-label={t("Arrêter le podcast")}
                onClick={player.stop}
              >
                <Icon name="stop" />
              </button>
            </div>
          </>
        }
        timeline={
          <MediaSeekTimeline
            media={player.episode()}
            position={player.position()}
            duration={player.duration()}
            step={1}
            disabled={["connecting", "error"].includes(player.status())}
            onSeek={player.seek}
          />
        }
      />
      <div class="player-options">
        <PlaybackViewLink
          available={!!player.episode()}
          current={props.playbackView}
          playing={player.status() === "playing"}
        />
        <PlayerAudioSettings disabled status={props.audioStatus} />
        <button
          class="speaker-button"
          aria-label={player.volume() === 0 ? t("Rétablir le son") : t("Couper le son")}
          aria-pressed={player.volume() === 0}
          onClick={player.mute}
        >
          <Icon name={player.volume() === 0 ? "muted" : "volume"} />
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label={t("Volume")}
          value={player.volume()}
          onInput={(e) => player.changeVolume(Number(e.currentTarget.value))}
        />
      </div>
    </footer>
  );
}
