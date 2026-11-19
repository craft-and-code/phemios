import { Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Shared navigation toggle for the playback view in the active footer. */
export function PlaybackViewLink(props: {
  available: boolean;
  current: boolean;
  playing: boolean;
}) {
  const label = () => t("Ouvrir la vue Lecture");
  return (
    <Show
      when={props.available}
      fallback={
        <button
          type="button"
          class="icon-button quiet playback-view-action"
          disabled
          aria-label={label()}
          title={label()}
        >
          <Icon name="visualizer" />
        </button>
      }
    >
      <a
        class="icon-button quiet playback-view-action"
        classList={{ "playback-view-playing": props.playing }}
        href="#/playback"
        data-view-toggle="playback"
        aria-current={props.current ? "page" : undefined}
        aria-label={label()}
        title={label()}
      >
        <Icon name="visualizer" />
      </a>
    </Show>
  );
}
