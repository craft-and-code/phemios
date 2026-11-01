import { CollectionCreateView } from "./CollectionCreateView";
import { webEnabled, webMode } from "../web/runtime";
import { composerExpression } from "../library/composers";
import { referenceSource } from "../library/sources";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import { onMount, onCleanup, Show } from "solid-js";
import { Icon } from "./Icon";
import { useLibrary } from "../library/context";
import { createSelectionCollection } from "../library/selection-collection";
import type { SourceId } from "../library/sources";
import type { Filters } from "../library/types";
/** Freeze the criteria at opening; Aède evaluates their future catalog matches. */
export function SelectionCollection(props: {
  section?: string;
  filters?: Filters;
  expression?: string;
  disabled?: boolean;
  reason?: string | undefined;
  source?: SourceId;
}) {
  const library = useLibrary();
  const source = () => props.source ?? library.source();
  const {
    draft,
    setDraft,
    draftSource,
    freeze,
    setFreeze,
    name,
    setName,
    error,
    setError,
    busy,
    message,
    setMessage,
    writable,
    save,
    open,
  } = createSelectionCollection(source, (source) =>
    source === "local" ? library.localSession() : library.serverSession(),
  );
  return (
    <div class="selection-collection">
      <button
        class="icon-button"
        disabled={
          (webEnabled() && webMode() === "demo") ||
          !writable() ||
          props.disabled ||
          (props.section === "composers" &&
            !!props.filters?.composers?.some(
              (reference) => referenceSource(reference) !== source(),
            ))
        }
        aria-label={t("Créer une collection depuis cette sélection")}
        title={props.reason ?? t("Créer une collection depuis ces filtres")}
        onClick={() => {
          const criteria = { ...props.filters, view: props.section };
          delete criteria.recentOnly;
          if (!criteria.genres?.length) delete criteria.genres;
          open(
            props.expression ??
              (props.section === "composers" && props.filters
                ? composerExpression(props.filters, source())
                : `browse-v1:${JSON.stringify(criteria)}`),
          );
        }}
      >
        <Icon name="library" />
      </button>
      <Show when={message()}>
        <Feedback
          class="selection-collection-notice"
          message={message()}
          onClose={() => setMessage("")}
        />
      </Show>
      <Show when={draft()}>
        {(_draft) => {
          let dialog: HTMLDialogElement | undefined;
          onMount(() => dialog?.showModal());
          onCleanup(() => dialog?.close());
          return (
            <dialog
              ref={(element) => {
                dialog = element;
              }}
              class="collection-dialog"
              aria-label={t("Créer une collection")}
              onCancel={(e) => {
                e.preventDefault();
                if (!busy()) setDraft(undefined);
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && !busy()) setDraft(undefined);
              }}
            >
              <CollectionCreateView
                source={draftSource()}
                name={name()}
                freeze={freeze()}
                busy={busy()}
                writable={writable()}
                error={error()}
                onName={setName}
                onFreeze={setFreeze}
                onClose={() => setDraft(undefined)}
                onSave={() => void save()}
                onClearError={() => setError("")}
              />
            </dialog>
          );
        }}
      </Show>
    </div>
  );
}
