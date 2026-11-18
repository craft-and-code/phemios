import { Icon } from "./Icon";
import { t } from "../i18n";
import { Show, type JSX } from "solid-js";
/** A single aligned action square stays separate from the M3U title and source metadata. */
export function SearchPlaylistRow(props: {
  title: string;
  detail: string;
  onPlay: () => void;
  artwork?: JSX.Element;
}) {
  return (
    <div class="global-m3u-row">
      <button
        class="icon-button"
        aria-label={t("Lire {0}", props.title)}
        title={t("Lire {0}", props.title)}
        onClick={props.onPlay}
      >
        <Icon name="play" />
      </button>
      <Show when={props.artwork}>
        {(artwork) => <div class="global-m3u-artwork">{artwork()}</div>}
      </Show>
      <span>
        <strong>{props.title}</strong>
        <small class="muted">{props.detail}</small>
      </span>
    </div>
  );
}
