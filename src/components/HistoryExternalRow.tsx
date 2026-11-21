import { For, Show } from "solid-js";
import { locale, t } from "../i18n";
import { Icon } from "./Icon";

/** Each external history row owns its programme disclosure. */
export function HistoryExternalRow(props: {
  name: string;
  artist?: string | undefined;
  album?: string | undefined;
  kind: "radio" | "podcast" | "video";
  disabled?: boolean;
  onPlay?: (() => void) | undefined;
  onEpisode?: ((title: string) => void) | undefined;
  expanded?: boolean;
  onExpanded?: (open: boolean) => void;
  items: readonly string[];
  at: number;
  duration: number;
}) {
  return (
    <li class="history-row history-external-row">
      <div classList={{ "history-music": props.kind === "video" }}>
        <Show when={props.artist}>
          <span class="history-artist">{props.artist}</span>
        </Show>
        <strong class="history-external-name">
          <Icon name={props.kind} />
          <Show when={props.kind === "video"}>
            <span class="sr-only">{t("Vidéo")}</span>
          </Show>
          <Show when={props.onPlay} fallback={props.name}>
            <button
              type="button"
              class="history-title"
              disabled={props.disabled}
              onClick={props.onPlay}
            >
              {props.name}
            </button>
          </Show>
        </strong>
        <Show when={props.album}>
          <small class="history-album">{props.album}</small>
        </Show>
        <Show when={props.items.length}>
          <details
            open={props.expanded}
            onToggle={(event) => props.onExpanded?.(event.currentTarget.open)}
          >
            <summary>
              {props.kind === "radio" ? t("Pistes diffusées") : t("Épisodes écoutés")}
            </summary>
            <ul>
              <For each={props.items}>
                {(label) => (
                  <li>
                    <Show when={props.onEpisode} fallback={label}>
                      {(play) => (
                        <button
                          type="button"
                          class="history-title"
                          disabled={props.disabled}
                          onClick={() => play()(label)}
                        >
                          {label}
                        </button>
                      )}
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </details>
        </Show>
      </div>
      <small class="history-visit">
        {new Date(props.at * 1000).toLocaleString(locale())} ·{" "}
        {t(
          props.kind === "video" ? "{0} s visionnées" : "{0} s écoutées",
          Math.round(props.duration / 1000),
        )}
      </small>
    </li>
  );
}
