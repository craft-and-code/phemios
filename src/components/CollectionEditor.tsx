import { createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede } from "../platform/desktop";
import {
  collectionSummary,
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
    async (scope) => {
      const row = collectionSummary(
        await requestAede(
          "/api/me/v1/collection",
          { id: scope.id },
          "GET",
          null,
          source,
          scope.owner,
        ),
      );
      if (row.id !== scope.id) throw new Error(t("Collection Aède invalide."));
      return row;
    },
  );
  return (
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
          [error, setError] = createSignal("");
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
              window.location.hash = "/advanced-search";
            }
          } catch (failure) {
            if (current()) setError(failure instanceof Error ? failure.message : String(failure));
          } finally {
            if (current()) setBusy(false);
          }
        }
        return (
          <CollectionEditView
            name={name()}
            expression={expression()}
            kind={row().kind}
            busy={busy() || !writable()}
            error={error()}
            onName={setName}
            onExpression={setExpression}
            onSave={() => void save()}
            onAdvanced={() => void advanced()}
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
}
