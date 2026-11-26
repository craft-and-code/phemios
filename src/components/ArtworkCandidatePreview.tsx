import { Show } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
import type { ArtworkCandidate } from "../library/artwork-review";
/** The preview is separate from catalogue artwork and has no implicit save action. */
export function ArtworkCandidatePreview(props: {
  candidate: ArtworkCandidate;
  busy: boolean;
  onReview: (accept: boolean) => void;
}) {
  const origin = () => props.candidate.origin;
  const source = () => {
    const value = origin();
    const url =
      value.provider === "commons"
        ? value.attribution.source
        : value.provider === "fanart" || value.provider === "discogs"
          ? value.source
          : undefined;
    return url &&
      /^(https:\/\/assets\.fanart\.tv\/|https:\/\/commons\.wikimedia\.org\/wiki\/File:|https:\/\/www\.discogs\.com\/label\/[1-9]\d*$)/.test(
        url,
      )
      ? url
      : undefined;
  };
  const credit = () => {
    const value = origin();
    return value.provider === "commons"
      ? `${value.attribution.author} · ${value.attribution.license}`
      : value.provider === "fanart"
        ? "Fanart.tv"
        : value.provider === "discogs"
          ? "Data provided by Discogs."
          : t("Image sélectionnée");
  };
  return (
    <figure class="artwork-candidate">
      <img
        src={props.candidate.url}
        alt={t("Image proposée pour {0}", props.candidate.name)}
        decoding="async"
      />
      <figcaption>
        <Show when={source()} fallback={credit()}>
          {(url) => (
            <a href={url()} target="_blank" rel="noreferrer">
              {credit()}
            </a>
          )}
        </Show>
      </figcaption>
      <div class="artwork-candidate-actions">
        <button
          type="button"
          class="icon-button"
          disabled={props.busy}
          aria-label={t("Conserver l’image de {0}", props.candidate.name)}
          title={t("Conserver l’image")}
          onClick={() => props.onReview(true)}
        >
          <Icon name="check" />
        </button>
        <button
          type="button"
          class="icon-button"
          disabled={props.busy}
          aria-label={t("Écarter l’image de {0}", props.candidate.name)}
          title={t("Écarter l’image")}
          onClick={() => props.onReview(false)}
        >
          <Icon name="close" />
        </button>
      </div>
    </figure>
  );
}
