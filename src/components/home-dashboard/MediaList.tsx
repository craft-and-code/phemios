import { IconButton } from "../../../packages/ui/IconButton";
import { createComputed, createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import type { HomeDashboardProps, HomeMediaItem } from "./types";
type MediaActions = Pick<HomeDashboardProps, "artwork" | "onOpen" | "onPlay">;
/** Existing host artwork remains authoritative; stories may supply already resident image URLs. */
export function MediaArtwork(props: {
  item: HomeMediaItem;
  actions: MediaActions;
  fallbackIcon?: string | undefined;
}) {
  const [failed, setFailed] = createSignal(false);
  const rendered = createMemo(() => props.actions.artwork?.(props.item, props.fallbackIcon));
  createEffect(() => {
    void props.item.image;
    setFailed(false);
  });
  return (
    <div
      aria-hidden="true"
      class="home-media-art"
      classList={{ "home-media-art-artist": props.item.kind === "artist" }}
    >
      <Show
        when={rendered()}
        fallback={
          <Show
            when={props.item.image && !failed()}
            fallback={
              <Icon
                name={
                  props.fallbackIcon ??
                  (props.item.kind === "artist"
                    ? "users"
                    : props.item.kind === "radio"
                      ? "radio"
                      : props.item.kind === "podcast"
                        ? "podcast"
                        : "disc")
                }
              />
            }
          >
            <img
              src={props.item.image}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setFailed(true)}
            />
          </Show>
        }
      >
        {(value) => value()}
      </Show>
    </div>
  );
}
/** Rankings keep navigation and explicit playback separate on mouse, touch and keyboard. */
export function MediaList(props: {
  items: readonly HomeMediaItem[];
  actions: MediaActions;
  ranked?: boolean;
  onRemove?: ((item: HomeMediaItem) => void) | undefined;
  removeBusy?: boolean | undefined;
  limit?: number | undefined;
  fallbackIcon?: string | undefined;
}) {
  const [rows, setRows] = createStore<HomeMediaItem[]>([]);
  createComputed(() => {
    // A refreshed snapshot has new objects even for rows still in the same scrollport.
    setRows(
      reconcile(
        props.items.slice(0, props.limit ?? props.items.length).map((item) => ({ ...item })),
        { key: "id" },
      ),
    );
  });
  return (
    <Show
      when={rows.length}
      fallback={<p class="home-empty">{t("Aucune écoute enregistrée pour cette sélection.")}</p>}
    >
      <ol class="home-media-list" classList={{ "home-media-ranked": props.ranked }}>
        <For each={rows}>
          {(item, index) => (
            <li>
              <Show when={props.ranked}>
                <span class="home-media-rank">{index() + 1}</span>
              </Show>
              <button
                type="button"
                class="home-media-open"
                onClick={() => props.actions.onOpen(item)}
                title={t("Ouvrir {0}", item.title)}
              >
                <MediaArtwork
                  item={item}
                  actions={props.actions}
                  fallbackIcon={props.fallbackIcon}
                />
                <span class="home-media-copy">
                  <strong>{item.title}</strong>
                  <Show when={item.unplayed}>
                    <small class="home-unplayed">
                      <Icon name="recent" />
                      {t("Nouvel épisode non écouté")}
                    </small>
                  </Show>
                  <Show when={item.subtitle}>
                    <small>{item.subtitle}</small>
                  </Show>
                </span>
              </button>
              <Show when={item.value}>
                <small class="home-media-value">{item.value}</small>
              </Show>
              <Show when={props.onRemove}>
                <IconButton
                  type="button"
                  class="icon-button quiet home-media-remove"
                  label={t("Retirer {0} de À écouter plus tard", item.title)}
                  title={t("Retirer {0} de À écouter plus tard", item.title)}
                  disabled={props.removeBusy}
                  onClick={() => props.onRemove?.(item)}
                  icon={<Icon name="trash" />}
                />
              </Show>
              <Show when={props.actions.onPlay && item.kind !== "genre" && item.playable !== false}>
                <IconButton
                  type="button"
                  class="icon-button quiet home-media-play"
                  label={t("Lire {0}", item.title)}
                  onClick={() => props.actions.onPlay?.(item)}
                  icon={<Icon name="play" />}
                />
              </Show>
            </li>
          )}
        </For>
      </ol>
    </Show>
  );
}
