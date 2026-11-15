import { For, Show, type JSX } from "solid-js";
import type { M3URow } from "../library/m3u-files";
import { PlaylistArtwork } from "./PlaylistArtwork";
import { t } from "../i18n";
/** File navigation never starts playback; row actions remain separate from the cover. */
export function M3UGallery(props: {
  rows: readonly M3URow[];
  source: string;
  covers: (row: M3URow) => readonly (string | undefined)[] | undefined;
  observeArtwork?: (row: M3URow) => (() => void) | undefined;
  onOpen: (row: M3URow) => void;
  actions: (row: M3URow) => JSX.Element;
}) {
  return (
    <div class="m3u-gallery">
      <For each={props.rows}>
        {(row) => (
          <article class="m3u-gallery-card">
            <button
              type="button"
              class="m3u-picture-button"
              aria-label={t("Consulter {0}", row.name)}
              onClick={() => props.onOpen(row)}
            >
              <PlaylistArtwork
                covers={props.covers(row)}
                observe={
                  row.artwork && props.observeArtwork
                    ? () => props.observeArtwork?.(row)
                    : undefined
                }
              />
            </button>
            <button type="button" class="m3u-title-button" onClick={() => props.onOpen(row)}>
              <strong>{row.name}</strong>
            </button>
            <Show when={row.track_count !== null}>
              <small>{t("{0} pistes", row.track_count)}</small>
            </Show>
            <small class="m3u-card-source">{props.source}</small>
            <Show when={row.path}>
              <small class="m3u-file-path" title={row.path}>
                {row.path}
              </small>
            </Show>
            <div class="m3u-gallery-actions">{props.actions(row)}</div>
          </article>
        )}
      </For>
    </div>
  );
}
