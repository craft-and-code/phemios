import { CollectionCreateView } from "./CollectionCreateView";
import { webEnabled, webMode } from "../web/runtime";
import { composerExpression } from "../library/composers";
import { referenceSource } from "../library/sources";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { Icon } from "./Icon";
import { useLibrary } from "../library/context";
import { createSelectionCollection } from "../library/selection-collection";
import type { SourceId } from "../library/sources";
import type { Filters } from "../library/types";
type ResultChoice = { id: string; label: string; expression: string };
/** Freeze the criteria at opening; Aède evaluates their future catalog matches. */
export function SelectionCollection(props: {
  section?: string;
  filters?: Filters;
  expression?: string;
  choices?: readonly ResultChoice[];
  preferredChoice?: string;
  disabled?: boolean;
  reason?: string | undefined;
  source?: SourceId;
}) {
  const library = useLibrary();
  const source = () => props.source ?? library.source();
  const [choices, setChoices] = createSignal<readonly ResultChoice[]>([]);
  const [chosen, setChosen] = createSignal("");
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
          const offered = props.choices ?? [];
          const selected =
            offered.find((option) => option.id === props.preferredChoice) ?? offered[0];
          setChoices(offered);
          setChosen(selected?.id ?? "");
          if (selected) {
            open(selected.expression);
            return;
          }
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
                {...(choices().length > 1
                  ? {
                      resultScope: {
                        value: chosen(),
                        options: choices().map((choice) => ({
                          value: choice.id,
                          label: choice.label,
                        })),
                        onChange: (id: string) => {
                          const choice = choices().find((choice) => choice.id === id);
                          if (!choice) return;
                          setChosen(id);
                          setDraft(choice.expression);
                          setError("");
                        },
                      },
                    }
                  : {})}
              />
            </dialog>
          );
        }}
      </Show>
    </div>
  );
}
