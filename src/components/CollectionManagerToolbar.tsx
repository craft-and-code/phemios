import { t } from "../i18n";
import type { CollectionKindFilter } from "../library/collection-kind-filter";
import { CatalogActions } from "./CatalogActions";
import { CollectionKindSelect } from "./CollectionKindSelect";
import { Icon } from "./Icon";
import { SelectionFilterEnd } from "./SelectionFilterEnd";

/** The collection manager keeps its controls mounted while opening an admitted collection. */
export function CollectionManagerToolbar(props: {
  count?: number | undefined;
  kind: CollectionKindFilter;
  reverse: boolean;
  compact: boolean;
  editing: boolean;
  waiting?: boolean;
  canCreate: boolean;
  onKind: (kind: CollectionKindFilter) => void;
  onReverse: () => void;
  onCompact: () => void;
  onCreate: () => void;
}) {
  return (
    <div class="collection-toolbar collection-manager-toolbar" inert={props.waiting}>
      <CollectionKindSelect value={props.kind} onChange={props.onKind} />
      <SelectionFilterEnd count={props.count}>
        <CatalogActions
          reverse={props.reverse}
          compact={props.compact}
          onReverse={props.onReverse}
          onCompact={props.onCompact}
        >
          <button
            type="button"
            class="icon-button collection-create"
            title={t("Créer une collection")}
            aria-label={t("Créer une collection")}
            aria-expanded={props.editing}
            aria-controls="collection-editor"
            disabled={!props.canCreate}
            onClick={props.onCreate}
          >
            <Icon name="library" />
          </button>
        </CatalogActions>
      </SelectionFilterEnd>
    </div>
  );
}
