import { t } from "../i18n";
import type { CollectionKindFilter } from "../library/collection-kind-filter";
import { CatalogActions } from "./CatalogActions";
import { CollectionKindSelect } from "./CollectionKindSelect";
import { ActionButton } from "./ActionButton";
import { SelectionFilterEnd } from "./SelectionFilterEnd";

/** The collection manager keeps its controls mounted while opening an admitted collection. */
export function CollectionManagerToolbar(props: {
  count?: number | undefined;
  kind: CollectionKindFilter;
  reverse: boolean;
  compact: boolean;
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
          <ActionButton
            type="button"
            class="collection-create"
            icon="plus"
            disabled={!props.canCreate}
            onClick={props.onCreate}
          >
            {t("Créer une collection")}
          </ActionButton>
        </CatalogActions>
      </SelectionFilterEnd>
    </div>
  );
}
