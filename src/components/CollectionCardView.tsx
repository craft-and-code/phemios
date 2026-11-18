import { For, Show, type JSX } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
/** One card owns both cover-first gallery and compact shelf presentations. */
export function CollectionCardView(props: {
  name: string;
  reference?: string | undefined;
  covers: readonly string[];
  renderCover: (reference: string) => JSX.Element;
  title: JSX.Element;
  coverActions?: JSX.Element;
  children?: JSX.Element;
  onOpen: () => void;
}) {
  return (
    <article class="collection-card" data-card-reference={props.reference}>
      <div class="album-cover collection-cover">
        <button
          type="button"
          class="collection-mosaic"
          data-cover-count={props.covers.length}
          aria-label={t("Voir les albums de {0}", props.name)}
          onClick={props.onOpen}
        >
          <Show when={props.covers.length} fallback={<Icon name="library" />}>
            <For each={props.covers.slice(0, 4)}>
              {(ref) => <span>{props.renderCover(ref)}</span>}
            </For>
          </Show>
        </button>
        {props.coverActions}
      </div>
      <div class="collection-card-information">{props.title}</div>
      <Show when={props.children}>
        <div class="collection-card-editor">{props.children}</div>
      </Show>
    </article>
  );
}
