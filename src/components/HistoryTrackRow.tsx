import { For, Show, type JSX } from "solid-js";
import { locale, t } from "../i18n";
import type { HistoryRow } from "../library/personal-reads";
import { HistoryMetadataLink } from "./HistoryMetadataLink";
/** Resume behavior and actions stay with the owner-aware host; the row owns readable visit geometry. */
export function HistoryTrackRow(props: {
  row: HistoryRow;
  disabled: boolean;
  onPlay: () => void;
  actions: JSX.Element;
}) {
  return (
    <li class="history-row">
      <div class="history-music">
        <Show when={props.row.artist || props.row.artists?.length}>
          <span class="history-artist" title={props.row.artist ?? undefined}>
            <Show when={props.row.artists?.length} fallback={props.row.artist}>
              <For each={props.row.artists}>
                {(artist, index) => (
                  <>
                    {index() > 0 ? " · " : ""}
                    <HistoryMetadataLink name={artist.name} reference={artist.reference} />
                  </>
                )}
              </For>
            </Show>
          </span>
        </Show>
        <button
          class="history-title"
          type="button"
          title={props.row.title}
          disabled={props.disabled}
          onClick={props.onPlay}
        >
          <span>{props.row.title}</span>
        </button>
        <Show when={props.row.album}>
          {(name) => (
            <small class="history-album" title={name()}>
              <HistoryMetadataLink name={name()} reference={props.row.release} />
            </small>
          )}
        </Show>
      </div>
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
