import { Show } from "solid-js";
import { t } from "../i18n";
import { historyCardLabel } from "../library/history-current";
import type { PlayableSelection } from "../library/playback-selection";
import { Icon } from "./Icon";
import { HistoryMetadataLink } from "./HistoryMetadataLink";

/** Current or paused listening stays above the history pages, with only the current timed verse. */
export function HistoryNowPlaying(props: {
  item: { title: string; artist?: string | undefined; album?: PlayableSelection["album"] };
  context?: string | undefined;
  kind?: "radio" | "podcast" | "video";
  paused: boolean;
  disabled: boolean;
  onResume: () => void;
  lyric?: string | undefined;
}) {
  return (
    <div class="history-current">
      <Icon
        name={props.paused ? "pause" : props.kind === "video" ? "volume" : (props.kind ?? "volume")}
      />
      <div class="history-current-info">
        <small>{historyCardLabel(props.paused)}</small>
        <button
          class="history-title"
          type="button"
          disabled={props.disabled}
          onClick={() => {
            if (props.paused) props.onResume();
          }}
        >
          {props.item.title}
        </button>
        <Show when={props.context}>
          {(text) => <small class="history-current-context">{text()}</small>}
        </Show>
        <Show when={props.item.artist || props.item.album}>
          <small class="history-current-context">
            <HistoryMetadataLink
              name={props.item.artist ?? ""}
              reference={props.item.album?.artist}
            />
            <Show when={props.item.album}>
              {(album) => (
                <>
                  {props.item.artist && " · "}
                  <HistoryMetadataLink name={album().title} reference={album().reference} />
                </>
              )}
            </Show>
          </small>
        </Show>
      </div>
      <Show when={props.kind === "video"}>
        <span class="history-current-video" role="img" aria-label={t("Vidéo")}>
          <Icon name="video" />
        </span>
      </Show>
      <Show when={props.lyric}>
        {(text) => (
          <p class="history-current-words" title={text()}>
            {text()}
          </p>
        )}
      </Show>
    </div>
  );
}
