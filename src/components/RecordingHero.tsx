import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { musicEntityLink } from "../library/music-entity";
import { Icon } from "./Icon";
import { RelationsEntry } from "./RelationsEntry";
import { TrackHero } from "./TrackHero";
import "./RecordingHero.css";

/** Unknown artwork reserves the same square as an available recording's associated edition. */
export function RecordingArtworkPlaceholder(props: { title: string }) {
  return (
    <div
      class="artwork real-art recording-artwork-placeholder"
      role="img"
      aria-label={t("Pochette : {0}", props.title)}
    >
      <Icon name="disc" />
    </div>
  );
}

/** Recordings reuse the exact track hero geometry; the controller supplies source-owned media. */
export function RecordingHero(props: {
  reference: string;
  title: string;
  album?: { reference: string; title: string } | undefined;
  cover?: JSX.Element;
}) {
  return (
    <TrackHero
      title={props.title}
      eyebrow={t("Enregistrement").toUpperCase()}
      cover={
        props.cover ?? (
          <div class="detail-cover-actions">
            <RecordingArtworkPlaceholder title={props.title} />
          </div>
        )
      }
    >
      <div class="music-entity-actions recording-hero-actions">
        <Show when={props.album}>
          {(album) => (
            <a class="phemios-button" href={musicEntityLink(album().reference)}>
              {t("Ouvrir l’album {0}", album().title)}
            </a>
          )}
        </Show>
        <RelationsEntry reference={props.reference} buttonStyle />
      </div>
    </TrackHero>
  );
}
