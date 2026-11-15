import { For, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { podcastArtworkUrl } from "../podcasts/artwork";
import { createKeyedRows } from "../library/keyed-rows";
export interface PodcastGalleryItem {
  url: string;
  title: string;
  author: string;
  artwork?: string | null | undefined;
}
/** Both retained subscriptions and directory results share one lazy-image gallery without moving pagination controls. */
export function PodcastGallery(props: {
  items: readonly PodcastGalleryItem[];
  selected?: string | undefined;
  disabled?: boolean;
  sourceLinks?: boolean;
  onSelect: (url: string) => void;
}) {
  const cards = createKeyedRows(
    () => props.items,
    (row) => row.url,
  );
  return (
    <div class="podcast-gallery">
      <div class="podcast-directory-grid">
        <For each={cards.keys()}>
          {(url) => {
            const row = cards.row(url);
            return (
              <article class="podcast-directory-card">
                <button
                  type="button"
                  class="podcast-directory-choice"
                  aria-pressed={props.selected === url}
                  disabled={props.disabled}
                  onClick={() => props.onSelect(url)}
                  aria-label={t("Consulter {0}", row().title)}
                >
                  <PodcastArtwork image={row().artwork} />
                  <strong title={row().title}>{row().title}</strong>
                  <small title={row().author}>{row().author || t("Auteur inconnu")}</small>
                </button>
                <Show when={props.sourceLinks}>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="podcast-directory-source"
                  >
                    {t("Voir sur Apple Podcasts")}
                    <Icon name="external" />
                  </a>
                </Show>
              </article>
            );
          }}
        </For>
      </div>
    </div>
  );
}
/** A keyed image resets its failure state when the selected show's artwork changes. */
export function PodcastArtwork(props: { image?: string | null | undefined }) {
  return (
    <span class="podcast-directory-artwork">
      <Icon name="podcast" />
      <Show when={props.image} keyed>
        {(image) => (
          <img
            src={podcastArtworkUrl(image)}
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            onError={(event) => {
              const element = event.currentTarget;
              if (element.getAttribute("src") !== image) element.src = image;
              else element.hidden = true;
            }}
          />
        )}
      </Show>
    </span>
  );
}
