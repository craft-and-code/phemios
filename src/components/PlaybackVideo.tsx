import { onCleanup, Show } from "solid-js";
import { presentVideoFrames } from "../library/video-frame";
import { t } from "../i18n";
import type { createAlbumVideoPlayback, VideoSelection } from "../library/album-video-playback";
import { Artwork } from "./Artwork";
import { Feedback } from "./Feedback";
import { PlaybackVideoView } from "./PlaybackVideoView";

export function PlaybackVideo(props: {
  player: ReturnType<typeof createAlbumVideoPlayback>;
  selection: VideoSelection;
  artist: string | undefined;
  expanded?: boolean;
}) {
  const player = props.player;
  const album = () => props.selection.album;
  return (
    <PlaybackVideoView
      title={player.title()}
      expanded={props.expanded ?? false}
      pausedFrame={player.source()?.liveFrames ? undefined : player.pausedFrame()}
      loading={!player.source() && player.status() === "loading"}
      progress={player.progress()}
      loadingLabel={player.compatible() ? t("Préparation d’une version compatible…") : undefined}
      artwork={
        <a href={`#/album/${encodeURIComponent(album().reference)}`} aria-label={album().title}>
          <Artwork album={album()} thumbnail />
        </a>
      }
      artist={
        <Show when={props.artist}>
          {(name) => (
            <Show when={album().artist} fallback={name()}>
              {(reference) => <a href={`#/artist/${encodeURIComponent(reference())}`}>{name()}</a>}
            </Show>
          )}
        </Show>
      }
    >
      <Show when={player.source()} keyed>
        {(media) => {
          let started = false;
          let node!: HTMLVideoElement;
          const isCurrent = () => player.source() === media;
          const observe = (status: Parameters<typeof player.observe>[1]) => {
            if (isCurrent()) player.observe(media.held, status);
          };
          const updateTime = (node: HTMLVideoElement) => {
            if (isCurrent()) player.updateTime(media.held, node);
          };
          return (
            <>
              <video
                width="960"
                height="540"
                playsinline
                preload="auto"
                aria-label={player.title()}
                crossorigin={media.meterable || player.portable() ? "anonymous" : undefined}
                src={media.url}
                ref={(element) => {
                  node = element;
                  player.attach(media.held, node);
                }}
                onLoadedMetadata={({ currentTarget }) => updateTime(currentTarget)}
                onLoadedData={({ currentTarget }) => {
                  if (isCurrent()) player.loadedFrame(media.held, currentTarget);
                }}
                onDurationChange={({ currentTarget }) => updateTime(currentTarget)}
                onTimeUpdate={({ currentTarget }) => updateTime(currentTarget)}
                onVolumeChange={({ currentTarget }) => {
                  if (isCurrent()) player.syncVolume(media.held, currentTarget);
                }}
                onPlay={({ currentTarget }) => {
                  if (isCurrent()) player.syncTransport(media.held, currentTarget);
                }}
                onPlaying={() => {
                  started = true;
                  observe("playing");
                }}
                onPause={({ currentTarget }) => {
                  if (!currentTarget.ended) {
                    if (isCurrent()) player.settlePause(media.held, currentTarget);
                    observe("paused");
                  }
                }}
                onWaiting={() => {
                  if (started) observe("paused");
                }}
                onSeeking={() => observe("paused")}
                onSeeked={({ currentTarget }) => {
                  if (isCurrent()) player.seeked(media.held, currentTarget);
                  if (
                    started &&
                    !currentTarget.paused &&
                    !currentTarget.ended &&
                    currentTarget.readyState >= currentTarget.HAVE_FUTURE_DATA
                  )
                    observe("playing");
                }}
                onEnded={() => {
                  started = false;
                  observe("ended");
                }}
                onError={({ currentTarget }) => {
                  if (
                    !started &&
                    isCurrent() &&
                    (currentTarget.error?.code === 2 || currentTarget.error?.code === 4) &&
                    player.retryPlain(media.held)
                  )
                    return;
                  started = false;
                  if (isCurrent()) player.fail(media.held, currentTarget.error?.code);
                }}
              />
              <Show when={media.liveFrames}>
                <canvas
                  class="playback-video-live-frame"
                  aria-hidden="true"
                  ref={(canvas) => onCleanup(presentVideoFrames(node, canvas))}
                />
              </Show>
            </>
          );
        }}
      </Show>
      <Feedback error persistent title={t("Lecture vidéo")} message={player.error()} />
    </PlaybackVideoView>
  );
}
