import { Icon } from "./Icon";
import { t } from "../i18n";
/** A single aligned action square stays separate from the M3U title and source metadata. */
export function SearchPlaylistRow(props: { title: string; detail: string; onPlay: () => void }) {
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
      <span>
        <strong>{props.title}</strong>
        <small class="muted">{props.detail}</small>
      </span>
    </div>
  );
}
