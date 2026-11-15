import { collectionSearchHash, validSearchInput } from "../library/search-input";
import { CollectionMode } from "./CollectionMode";
import { CollectionEditorDialog } from "./CollectionEditorDialog";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  readCollectionSummary,
  editCollectionDefinition,
  type CollectionSummary,
} from "../library/collection-content";
import { projectRule } from "../library/query-editor";
import { CollectionEditView } from "./CollectionEditView";
import { ManualCollectionDialog } from "./ManualCollectionDialog";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Capture and reread the selected immutable collection before exposing its inline editor. */
export function CollectionEditor(props: {
  id: string;
  modal?: boolean;
  onNavigate: (hash: string) => void;
  onClose: (updated?: CollectionSummary) => void;
}) {
  const library = useLibrary(),
    owner = library.session(),
    source = library.source();
  let alive = true;
  const current = () => alive && owner === library.session() && source === library.source();
  onCleanup(() => {
    alive = false;
  });
  const read = createDiagnosticRead(
    () => (current() && owner ? { id: props.id, owner } : false),
    (scope, admission) => readCollectionSummary(scope.id, source, scope.owner, admission.current),
  );
  const [modalBusy, setModalBusy] = createSignal(false);
  const content = (
    <Show
      when={read.current()}
      keyed
      fallback={
        <div class="collection-inline-editor">
          <Feedback persistent error message={read.error()} />
          <button type="button" onClick={() => void read.refetch()} disabled={read.pending()}>
            {t("Actualiser")}
          </button>
          <button type="button" onClick={() => props.onClose()}>
            {t("Fermer")}
          </button>
        </div>
      }
    >
      {(initial) => {
        const [row, setRow] = createSignal(initial),
          [name, setName] = createSignal(initial.name),
          [expression, setExpression] = createSignal(initial.expression),
          [busy, setBusy] = createSignal(false),
          [modeBusy, setModeBusy] = createSignal(false),
          [error, setError] = createSignal("");
        createEffect(() => setModalBusy(busy() || modeBusy()));
        const writable = () => current() && !!owner && owner.account.role !== "auditor";
        async function save() {
          if (!writable() || !owner || busy()) return;
          setBusy(true);
          setError("");
          try {
            const updated = await editCollectionDefinition(
              row(),
              name(),
              row().kind === "smart" ? expression() : undefined,
              source,
              owner,
              current,
            );
            if (current() && updated) props.onClose(updated);
          } catch (failure) {
            if (current()) setError(failure instanceof Error ? failure.message : String(failure));
          } finally {
            if (current()) setBusy(false);
          }
        }
        async function advanced() {
          if (!writable() || !owner || busy()) return;
          setBusy(true);
          setError("");
          try {
            const projection = await projectRule(
              { expression: expression() },
              source,
              owner,
              current,
            );
            if (current() && projection) {
              library.advancedSearch.editCollection(
                { row: row(), name: name(), source, owner },
                projection,
              );
              props.onNavigate("#/advanced-search");
            }
          } catch (failure) {
            if (current()) setError(failure instanceof Error ? failure.message : String(failure));
          } finally {
            if (current()) setBusy(false);
          }
        }
        return (
          <CollectionEditView
            mode={
              <>
                <CollectionMode
                  row={row()}
                  onBusy={setModeBusy}
                  editing={!busy() && name() === row().name && expression() === row().expression}
                  onChanged={() => void read.refetch()}
                />
                <Show when={name() !== row().name || expression() !== row().expression}>
                  <small>{t("Enregistrez les modifications avant de changer le mode.")}</small>
                </Show>
              </>
            }
            name={name()}
            expression={expression()}
            kind={row().kind}
            busy={busy() || modeBusy() || !writable()}
            error={error()}
            onName={setName}
            onExpression={setExpression}
            onSave={() => void save()}
            onAdvanced={() => void advanced()}
            onTestSearch={() => {
              if (!current() || !expression().trim()) return;
              const href = collectionSearchHash(expression(), source);
              const query = new URLSearchParams(href.slice(href.indexOf("?") + 1)).get("q");
              if (!query || !validSearchInput(query)) {
                setError(t("Cette recherche dépasse la longueur autorisée."));
                return;
              }
              props.onClose();
              props.onNavigate(href);
            }}
            onClose={() => props.onClose(row())}
          >
            <Show when={row().kind === "manual" && owner}>
              {(account) => (
                <ManualCollectionDialog
                  inline
                  disabled={busy() || !writable()}
                  row={row()}
                  source={source}
                  owner={account()}
                  current={current}
                  onChanged={setRow}
                  onClose={() => props.onClose(row())}
                  onBusy={setBusy}
                />
              )}
            </Show>
          </CollectionEditView>
        );
      }}
    </Show>
  );
  return (
    <Show when={props.modal} fallback={content}>
      <CollectionEditorDialog busy={modalBusy()} onClose={() => props.onClose()}>
        {content}
      </CollectionEditorDialog>
    </Show>
  );
}
