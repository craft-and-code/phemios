import { For, Show, type JSX } from "solid-js";
import { PlaylistArtwork } from "./PlaylistArtwork";
import { EmptyState } from "./EmptyState";
import { t } from "../i18n";
/** Preview titles are inert text from Aède; only explicit actions resolve audio entries. */
export function M3UPreview(props: {
  name: string;
  path?: string | undefined;
  titles: readonly string[];
  covers: readonly (string | undefined)[] | undefined;
  observeArtwork?: (() => (() => void) | undefined) | undefined;
  source: string;
  actions: JSX.Element;
}) {
  return (
    <div class="m3u-detail-view">
      <div class="m3u-detail-summary">
        <PlaylistArtwork covers={props.covers} observe={props.observeArtwork} />
        <div>
          <h2>{props.name}</h2>
          <p>
            {t("{0} pistes", props.titles.length)} · {props.source}
          </p>
          <Show when={props.path}>
            <p class="m3u-file-path" title={props.path}>
              {props.path}
            </p>
          </Show>
          <div class="m3u-gallery-actions">{props.actions}</div>
        </div>
      </div>
      <Show
        when={props.titles.length}
        fallback={<EmptyState icon="playlist">{t("Cette liste M3U est vide.")}</EmptyState>}
      >
        <ol class="m3u-detail-tracks" tabIndex={0} aria-label={props.name}>
          <For each={props.titles}>{(title) => <li>{title}</li>}</For>
        </ol>
      </Show>
    </div>
  );
}
