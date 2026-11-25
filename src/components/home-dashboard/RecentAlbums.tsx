import { For } from "solid-js";
import { MediaArtwork } from "./MediaList";
import { t } from "../../i18n";
import type { HomeDashboardProps, HomeMediaItem } from "./types";
/** Native horizontal browsing keeps the addition order and album actions reachable by keyboard. */
export function RecentAlbums(props: { items: readonly HomeMediaItem[]; host: HomeDashboardProps }) {
  return (
    <div
      class="home-recent-albums"
      role="region"
      aria-label={t("Derniers albums ajoutés")}
      tabindex="0"
    >
      <For each={props.items}>
        {(item) => (
          <article class="home-recent-album">
            <div class="home-recent-artwork cover-corners">
              <button
                type="button"
                class="home-recent-cover"
                onClick={() => props.host.onOpen(item)}
                aria-label={t("Ouvrir {0}", item.title)}
              >
                <MediaArtwork item={item} actions={props.host} />
              </button>
              {props.host.albumActions?.(item)}
            </div>
            <div class="home-recent-caption">
              <button type="button" onClick={() => props.host.onOpen(item)} title={item.title}>
                {item.title}
              </button>
            </div>
          </article>
        )}
      </For>
    </div>
  );
}
