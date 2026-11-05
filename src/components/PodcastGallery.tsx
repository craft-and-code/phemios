import { createEffect, createMemo, createSignal, on, For, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { Pagination } from "./Pagination";
export interface PodcastGalleryItem {
  url: string;
  title: string;
  author: string;
  artwork?: string | null | undefined;
}
/** Both retained subscriptions and directory results share finite, selectable cover pages. */
export function PodcastGallery(props: {
  items: readonly PodcastGalleryItem[];
  selected?: string | undefined;
  disabled?: boolean;
  sourceLinks?: boolean;
  onSelect: (url: string) => void;
}) {
  const size = 12,
    [offset, setOffset] = createSignal(0);
  const identity = createMemo(() => JSON.stringify(props.items.map((row) => row.url)));
  createEffect(on(identity, () => setOffset(0), { defer: true }));
  const rows = () => props.items.slice(offset(), offset() + size);
  return (
    <div class="podcast-gallery">
      <div class="podcast-directory-grid">
        <For each={rows()}>
          {(row) => (
            <article class="podcast-directory-card">
              <button
                type="button"
                class="podcast-directory-choice"
                aria-pressed={props.selected === row.url}
                disabled={props.disabled}
                onClick={() => props.onSelect(row.url)}
                aria-label={t("Consulter {0}", row.title)}
              >
                <PodcastArtwork image={row.artwork} />
                <strong title={row.title}>{row.title}</strong>
                <small title={row.author}>{row.author || t("Auteur inconnu")}</small>
              </button>
              <Show when={props.sourceLinks}>
                <a
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="podcast-directory-source"
                >
                  {t("Voir sur Apple Podcasts")}
                  <Icon name="external" />
                </a>
              </Show>
            </article>
          )}
        </For>
      </div>
      <Show when={props.items.length > size}>
        <Pagination
          offset={offset()}
          size={size}
          total={props.items.length}
          count={rows().length}
          busy={!!props.disabled}
          onOffset={setOffset}
        />
      </Show>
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
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
      </Show>
    </span>
  );
}
