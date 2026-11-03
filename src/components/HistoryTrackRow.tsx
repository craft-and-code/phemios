import { Show, type JSX } from "solid-js";
import { locale, t } from "../i18n";
import type { HistoryRow } from "../library/personal-reads";
/** Resume behavior and actions stay with the owner-aware host; the row owns readable visit geometry. */
export function HistoryTrackRow(props: {
  row: HistoryRow;
  disabled: boolean;
  onPlay: () => void;
  actions: JSX.Element;
}) {
  return (
    <li class="history-row">
      <button
        class="history-title"
        title={props.row.title}
        disabled={props.disabled}
        onClick={props.onPlay}
      >
        {props.row.title}
      </button>
      <div class="history-visit">
        <small>
          {new Date(props.row.at * 1000).toLocaleString(locale())} ·{" "}
          {props.row.ms_played === null
            ? t("Durée inconnue")
            : t("{0} s écoutées", Math.round(props.row.ms_played / 1000))}
        </small>
        <Show
          when={!props.row.error && props.row.completed !== true && props.row.position_ms == null}
        >
          <small>{t("Position d’arrêt inconnue : lecture depuis le début.")}</small>
        </Show>
        <Show when={props.row.error}>
          <small>{props.row.error}</small>
        </Show>
      </div>
      {props.actions}
    </li>
  );
}
