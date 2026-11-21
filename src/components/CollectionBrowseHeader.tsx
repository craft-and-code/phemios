import { CatalogActions } from "./CatalogActions";
import { SelectionFilterEnd } from "./SelectionFilterEnd";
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
      </div>
      <SelectionFilterEnd count={props.count}>
        <CatalogActions
          reverse={props.reverse}
          compact={props.presentation === "list"}
          coverFlow={props.presentation === "cover-flow"}
          onReverse={props.onReverse}
          onCompact={() => props.onPresentation(props.presentation === "list" ? "grid" : "list")}
          onCoverFlow={() =>
            props.onPresentation(props.presentation === "cover-flow" ? "grid" : "cover-flow")
          }
        />
      </SelectionFilterEnd>
    </header>
  );
}
