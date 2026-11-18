import { CatalogActions } from "./CatalogActions";
import { Show } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
/** Collection contents own their presentation controls; the manager keeps its separate grid/list state. */
export function CollectionBrowseHeader(props: {
  name: string;
  count?: number | undefined;
  presentation: "grid" | "list" | "cover-flow";
  reverse: boolean;
  onBack: () => void;
  onReverse: () => void;
  onPresentation: (value: "grid" | "list" | "cover-flow") => void;
}) {
  return (
    <header class="collection-toolbar collection-browse-header">
      <div class="collection-browse-title">
        <button
          class="icon-button"
          aria-label={t("Retour aux collections")}
          title={t("Retour aux collections")}
          onClick={props.onBack}
        >
          <Icon name="back" />
        </button>
        <h2 title={props.name}>{props.name}</h2>
        <Show when={props.count !== undefined}>
          <span class="muted">{t("{0} résultat(s)", props.count!)}</span>
        </Show>
      </div>
      <CatalogActions
        reverse={props.reverse}
        compact={props.presentation === "list"}
        coverFlow={props.presentation === "cover-flow"}
        onReverse={props.onReverse}
        onCompact={() => props.onPresentation("list")}
        onGrid={() => props.onPresentation("grid")}
        onCoverFlow={() => props.onPresentation("cover-flow")}
      />
    </header>
  );
}
