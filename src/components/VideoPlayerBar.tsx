import { MediaSeekTimeline } from "./MediaSeekTimeline";
import { PlayButton } from "../../packages/ui";
import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import type { createAlbumVideoPlayback, VideoSelection } from "../library/album-video-playback";
import type { createMixedQueue } from "../library/mixed-queue";
import { PlayingBarsView } from "./PlayingBarsView";
import { Icon } from "./Icon";
import { PlayerAudioSettings } from "./PlayerAudioSettings";
import { PlayerTransport } from "./PlayerTransport";
import { PlaybackViewLink } from "./PlaybackViewLink";

export function VideoPlayerBar(props: {
  player: Pick<
    ReturnType<typeof createAlbumVideoPlayback>,
    | "transportPlaying"
    | "source"
    | "status"
    | "canStep"
    | "step"
    | "title"
    | "level"
    | "toggle"
    | "stop"
    | "position"
    | "duration"
    | "seek"
    | "volume"
    | "mute"
    | "changeVolume"
  >;
  selection: VideoSelection;
  artist: string | undefined;
  playbackView: boolean;
  receivers?: JSX.Element;
  audioStatus?: () => JSX.Element;
  artwork: JSX.Element;
  queue?: Pick<ReturnType<typeof createMixedQueue>, "action" | "canStep">;
}) {
  const player = props.player;
  const album = () => props.selection.album;
  const playing = player.transportPlaying;
  const ready = () => !!player.source() && player.status() !== "error";
  const queued = () => (props.selection.queued ? props.queue : undefined);
  const canStep = (direction: -1 | 1) => queued()?.canStep(direction) ?? player.canStep(direction);
  const step = (direction: -1 | 1) => {
    const queue = queued();
    if (queue) void queue.action(direction === -1 ? "previous" : "next");
    else player.step(direction);
  };
  return (
    <footer class="player-bar video-player" aria-label={t("Lecture vidéo")}>
      <div class="now-playing">
        <a
          class="playing-cover"
          href={`#/album/${encodeURIComponent(album().reference)}`}
          aria-label={album().title}
        >
          {props.artwork}
        </a>
        <span>
          <span class="playing-title-line">
            <strong>
              <span class="playing-position">
                {(props.selection.firstNumber ?? 1) + props.selection.index}/
                {props.selection.albumTotal ?? props.selection.list.items.length}
              </span>
              <PlayingBarsView
                reference={props.selection.video.id}
                playing={player.status() === "playing"}
                level={player.level()}
              />
              <span class="playing-track-link">{player.title()}</span>
            </strong>
          </span>
          <small class="playing-artist-line">
            <span class="playing-video-kind" role="img" aria-label={t("Vidéo")}>
              <Icon name="video" />
            </span>
            <Show when={album().artist && props.artist} fallback={props.artist}>
              <a href={`#/artist/${encodeURIComponent(album().artist!)}`}>{props.artist}</a>
            </Show>
          </small>
        </span>
      </div>
      <PlayerTransport
        controls={
          <>
            <button
              type="button"
              class="icon-button quiet"
              aria-label={t("Vidéo précédente")}
              disabled={!canStep(-1)}
              onClick={() => step(-1)}
            >
              <Icon name="previous" />
            </button>
            <div class="play-control">
              <PlayButton
                class="play-button"
                label={playing() ? t("Mettre en pause") : t("Reprendre la vidéo")}
                disabled={!ready()}
                onClick={player.toggle}
                state={playing() ? "pause" : "play"}
              />
              <button
                type="button"
                class="icon-button transport-stop"
                aria-label={t("Arrêter la vidéo")}
                onClick={() => {
                  const queue = queued();
                  if (queue) void queue.action("stop");
                  else player.stop();
                }}
              >
                <Icon name="stop" />
              </button>
            </div>
            <button
              type="button"
              class="icon-button quiet"
              aria-label={t("Vidéo suivante")}
              disabled={!canStep(1)}
              onClick={() => step(1)}
            >
              <Icon name="next" />
            </button>
          </>
        }
        timeline={
          <MediaSeekTimeline
            media={player.source()}
            position={player.position()}
            duration={player.duration()}
            step={"any"}
            disabled={!ready()}
            onSeek={player.seek}
          />
        }
      />
      <div class="player-options">
        <PlaybackViewLink available current={props.playbackView} playing={playing()} />
        <PlayerAudioSettings disabled={!props.receivers} status={props.audioStatus}>
          {props.receivers}
        </PlayerAudioSettings>
        <button
          type="button"
          class="speaker-button"
          aria-label={player.volume() === 0 ? t("Rétablir le son") : t("Couper le son")}
          aria-pressed={player.volume() === 0}
          disabled={!ready()}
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
          disabled={!ready()}
          onInput={(event) => player.changeVolume(Number(event.currentTarget.value))}
        />
      </div>
    </footer>
  );
}
