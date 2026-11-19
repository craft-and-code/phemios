import { Show } from "solid-js";
import type { Episode, Podcast } from "../podcasts/feed";
import { t, locale } from "../i18n";
import { PodcastArtwork } from "./PodcastGallery";
import "./PlaybackCoverDetails.css";

/** Programme details for the active episode; the finite seek remains in the footer. */
export function PlaybackPodcast(props: { podcast: Podcast; episode: Episode }) {
  return (
    <section class="playback-cover-host playback-external" aria-label={t("Lecture podcast")}>
      <div class="playback-cover-details">
        <div class="playback-cover-left">
          <div class="playback-cover-perspective external-programme-art">
            <PodcastArtwork image={props.podcast.image} />
          </div>
        </div>
        <div class="playback-cover-information">
          <p class="eyebrow">{t("Podcast")}</p>
          <h1>{props.episode.title}</h1>
          <h2>
            <a href={"#/podcasts?feed=" + encodeURIComponent(props.podcast.url)}>
              {props.podcast.title}
            </a>
          </h2>
          <Show when={props.podcast.author}>
            <p class="playback-cover-album">{props.podcast.author}</p>
          </Show>
          <Show when={props.episode.date}>
            {(date) => <p class="muted">{new Date(date()).toLocaleDateString(locale())}</p>}
          </Show>
          <Show when={props.episode.summary}>
            <p>{props.episode.summary}</p>
          </Show>
        </div>
      </div>
    </section>
  );
}
