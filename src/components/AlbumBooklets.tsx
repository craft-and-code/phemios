import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { AlbumBooklet } from "../library/album-booklets";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
/** Present one explicit OS-viewer action per document; an empty album has no document icon. */
export function AlbumBooklets(props: {
  items: readonly AlbumBooklet[];
  busy?: string;
  error?: string;
  onOpen: (item: AlbumBooklet) => void;
  onRetry?: () => void;
}) {
  return (
    <span class="album-booklets">
      <For each={props.items}>
        {(item) => (
          <button
            class="icon-button quiet"
            title={t("Ouvrir le livret numérique : {0}", item.name)}
            aria-label={t("Ouvrir le livret numérique : {0}", item.name)}
            aria-busy={props.busy === item.id ? true : undefined}
            disabled={!!props.busy}
            onClick={() => props.onOpen(item)}
          >
            <Icon name="book" />
          </button>
        )}
      </For>
      <Show when={props.error}>
        <Feedback message={props.error ?? ""} error persistent />
        <Show when={props.onRetry}>
          <button class="text-button" onClick={() => props.onRetry?.()}>
            {t("Actualiser les livrets")}
          </button>
        </Show>
      </Show>
    </span>
  );
}
