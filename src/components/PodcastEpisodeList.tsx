import { For, Show, type JSX } from "solid-js";
import { t, locale } from "../i18n";
import { Icon } from "./Icon";
import { EmptyState } from "./EmptyState";
import { Pagination } from "./Pagination";
import { createEpisodePaging, episodePageSize } from "../podcasts/paging";
import type { Episode } from "../podcasts/feed";
/** Bounded episode presentation; callers retain account, download and playback admission. */
export function PodcastEpisodeList(props: {
  episodes: readonly Episode[];
  scope: unknown;
  listened?: ((episode: Episode) => boolean) | undefined;
  onListened?: ((episode: Episode, listened: boolean) => void) | undefined;
  marking?: boolean | undefined;
  actions: (episode: Episode) => JSX.Element;
}) {
  const page = createEpisodePaging(
    () => props.episodes,
    () => props.scope,
  );
  return (
    <div class="podcast-episode-results">
      <ul>
        <For each={page.rows()}>
          {(row) => (
            <li>
              <div class="podcast-episode-text">
                <strong>{row.title}</strong>
                <div class="podcast-episode-meta">
                  <Show when={props.listened}>
                    <span
                      class="podcast-episode-status"
                      classList={{ "podcast-listened": !!props.listened?.(row) }}
                    >
                      <button
                        type="button"
                        class="podcast-completion-toggle"
                        aria-pressed={!!props.listened?.(row)}
                        aria-label={
                          props.listened?.(row)
                            ? t("Marquer {0} comme non écouté", row.title)
                            : t("Marquer {0} comme écouté", row.title)
                        }
                        disabled={!props.onListened || props.marking}
                        onClick={() => props.onListened?.(row, !props.listened?.(row))}
                      >
                        <Icon name={props.listened?.(row) ? "check" : "circle"} />
                        <span>{props.listened?.(row) ? t("Écouté") : t("Non écouté")}</span>
                      </button>
                    </span>
                  </Show>
                  <Show when={row.date || row.duration}>
                    <small>
                      {row.date ? new Date(row.date).toLocaleDateString(locale()) : ""}
                      {row.date && row.duration ? " · " : ""}
                      {row.duration
                        ? `${Math.floor(row.duration / 60)}:${String(Math.floor(row.duration % 60)).padStart(2, "0")}`
                        : ""}
                    </small>
                  </Show>
                </div>
                <Show when={row.summary}>
                  <p>{row.summary}</p>
                </Show>
              </div>
              <div class="podcast-episode-actions">{props.actions(row)}</div>
            </li>
          )}
        </For>
      </ul>
      <Show when={page.total() > episodePageSize}>
        <Pagination
          offset={page.offset()}
          size={episodePageSize}
          total={page.total()}
          count={page.rows().length}
          onOffset={page.select}
        />
      </Show>
      <Show when={!page.total()}>
        <EmptyState icon="podcast">{t("Aucun épisode dans cette sélection.")}</EmptyState>
      </Show>
    </div>
  );
}
