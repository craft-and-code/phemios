import { Show, type JSX } from "solid-js";
import { musicEntityLink } from "../library/music-entity";

/** Anchor the current track identity while its optional source badges load. */
export function PlaybackTrackHeader(props: {
  title: string | undefined;
  titleHref: string;
  artist: string | undefined;
  artistReference?: string | null | undefined;
  cover?: JSX.Element;
  badges?: JSX.Element;
}) {
  return (
    <header class="playback-view-header playback-track-header">
      {props.cover}
      <div>
        <h1>
          <a class="playback-track-label" href={props.titleHref} title={props.title}>
            {props.title}
          </a>
        </h1>
        <p class="playback-view-artist" title={props.artist}>
          <Show
            when={props.artist && props.artistReference}
            fallback={<span class="playback-track-label">{props.artist}</span>}
          >
            {(reference) => (
              <a class="playback-track-label" href={musicEntityLink(reference())}>
                {props.artist}
              </a>
            )}
          </Show>
        </p>
        <div class="playback-track-badges">{props.badges}</div>
      </div>
    </header>
  );
}
