import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { AlbumBooklet } from "../library/album-booklets";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { Button } from "../../packages/ui/Button";
import "./AlbumBooklets.css";
/** Readable PDF labels delegate exact document selection to the native OS-viewer adapter. */
export function AlbumBooklets(props: {
  items: readonly AlbumBooklet[];
  busy?: string;
  error?: string;
  onOpen: (item: AlbumBooklet) => void;
  onRetry?: () => void;
}) {
  return (
    <Show when={props.items.length || props.error}>
      <div class="album-booklets">
        <For each={props.items}>
          {(item) => (
            <Button
              class="album-booklet-label"
              icon={<Icon name="book" />}
              title={t("Ouvrir le livret numérique : {0}", item.name)}
              aria-label={t("Ouvrir le livret numérique : {0}", item.name)}
              busy={props.busy === item.id}
              disabled={!!props.busy}
              onClick={() => props.onOpen(item)}
            >
              <span class="album-booklet-name">
                {props.items.length === 1 ? "Digital Booklet" : item.name.replace(/\.pdf$/i, "")}
              </span>
              <small class="album-booklet-format">PDF</small>
            </Button>
          )}
        </For>
        <Show when={props.error}>
          <Feedback message={props.error ?? ""} error persistent />
          <Show when={props.onRetry}>
            <Button tone="ghost" onClick={() => props.onRetry?.()}>
              {t("Actualiser les livrets")}
            </Button>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
