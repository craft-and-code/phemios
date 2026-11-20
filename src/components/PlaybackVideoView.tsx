import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import "./PlaybackVideo.css";

export function PlaybackVideoView(props: {
  artwork: JSX.Element;
  artist: JSX.Element;
  title: string;
  loading?: boolean;
  progress?: number;
  loadingLabel?: string | undefined;
  expanded?: boolean;
  pausedFrame?: HTMLCanvasElement | undefined;
  children: JSX.Element;
}) {
  return (
    <section
      class="playback-video"
      classList={{ "video-expanded": props.expanded }}
      aria-label={t("Lecture vidéo")}
    >
      <div class="playback-video-metadata" inert={props.expanded}>
        <header class="playback-view-header">
          {props.artwork}
          <div>
            <p class="eyebrow">{t("Vidéo")}</p>
            <h1>{props.title}</h1>
            <p>{props.artist}</p>
          </div>
        </header>
      </div>
      <div class="playback-video-media">
        <Show when={props.loading}>
          <div class="playback-video-loading">
            <Show when={props.loadingLabel}>{(label) => <p role="status">{label()}</p>}</Show>
            <Show
              when={props.progress}
              fallback={
                <progress
                  aria-label={props.loadingLabel ?? t("Chargement de la vidéo")}
                  max="100"
                />
              }
            >
              {(value) => (
                <progress
                  aria-label={props.loadingLabel ?? t("Chargement de la vidéo")}
                  max="100"
                  value={value()}
                />
              )}
            </Show>
          </div>
        </Show>
        {props.children}
        <Show when={props.pausedFrame}>
          {(frame) => (
            <div class="playback-video-paused-frame" aria-hidden="true">
              {frame()}
            </div>
          )}
        </Show>
      </div>
    </section>
  );
}
