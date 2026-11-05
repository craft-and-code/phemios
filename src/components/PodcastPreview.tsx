import { Show, type JSX } from "solid-js";
import type { Podcast } from "../podcasts/feed";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import { PodcastArtwork } from "./PodcastGallery";
import { t } from "../i18n";
/** Browsing episodes does not persist a subscription or start media. */
export function PodcastPreview(props: {
  feed: Podcast;
  subscribed: boolean;
  canSubscribe: boolean;
  busy: boolean;
  onBack?: (() => void) | undefined;
  actions?: JSX.Element;
  onSubscribe: () => void;
  children: JSX.Element;
}) {
  return (
    <section class="podcast-preview" aria-label={t("Aperçu du podcast")}>
      <div class="podcast-preview-heading">
        <PodcastArtwork image={props.feed.image} />
        <div class="podcast-preview-text">
          <h2>{props.feed.title}</h2>
          <p class="muted">{props.feed.author}</p>
          <Show when={!props.subscribed} fallback={<span class="muted">{t("Déjà abonné")}</span>}>
            <ActionButton
              icon="plus"
              busy={props.busy}
              disabled={!props.canSubscribe || props.busy}
              onClick={props.onSubscribe}
            >
              {t("S’abonner")}
            </ActionButton>
          </Show>
        </div>
        <div class="podcast-preview-actions">
          {props.actions}
          <Show when={props.onBack}>
            <button
              class="icon-button quiet"
              aria-label={t("Fermer l’aperçu")}
              title={t("Fermer l’aperçu")}
              onClick={() => props.onBack?.()}
            >
              <Icon name="close" />
            </button>
          </Show>
        </div>
      </div>
      <div class="podcast-directory-heading">
        <h3>{t("Les épisodes")}</h3>
        <span class="muted">
          {t(
            props.feed.episodes.length === 1 ? "{0} épisode" : "{0} épisodes",
            props.feed.episodes.length,
          )}
        </span>
      </div>
      {props.children}
    </section>
  );
}
