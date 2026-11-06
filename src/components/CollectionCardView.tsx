import { For, Show, type JSX } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
/** One card owns both cover-first gallery and compact shelf presentations. */
export function CollectionCardView(props: {
  name: string;
  covers: readonly string[];
  renderCover: (reference: string) => JSX.Element;
  title: JSX.Element;
  actions?: JSX.Element;
  children?: JSX.Element;
  onOpen: () => void;
}) {
  return (
    <article class="collection-card">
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
      <div class="collection-card-information">
        {props.title}
        <Show when={props.actions}>
          <div class="collection-card-actions">{props.actions}</div>
        </Show>
      </div>
      <Show when={props.children}>
        <div class="collection-card-editor">{props.children}</div>
      </Show>
    </article>
  );
}
