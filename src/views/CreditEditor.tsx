import { createSignal, Show, onCleanup, createEffect } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { readEditableCredits, editCredits, type CreditRow } from "../library/library-tools";
import { CreditEditorView, CreditEditorPanel } from "../components/CreditEditorView";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { Feedback } from "../components/Feedback";
import { RefreshButton } from "../components/RefreshButton";
import "../components/LibraryTools.css";
/** Corrections target the exact musical scope and the authenticated source, including after navigation. */
export function CreditEditor(props: { reference: string; onSaved?: () => unknown }) {
  const library = useLibrary(),
    [offset, setOffset] = createSignal(0),
    [open, setOpen] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const [deleting, setDeleting] = createSignal<{ row: CreditRow; revision: string }>();
  const [fields, setFields] = createSignal({ artist: "", role: "", instrument: "", mbid: "" });
  let alive = true,
    generation = 0;
  onCleanup(() => {
    alive = false;
    generation++;
  });
  createEffect(() => {
    void props.reference;
    library.sessionFor(props.reference);
    generation++;
    setDeleting(undefined);
    setBusy(false);
    setOffset(0);
    setError("");
    setFields({ artist: "", role: "", instrument: "", mbid: "" });
  });
  const read = createDiagnosticRead(
    () => {
      const owner = library.sessionFor(props.reference);
      return open() && owner?.account.role === "admin"
        ? { reference: props.reference, owner, offset: offset() }
        : false;
    },
    (key, current) => readEditableCredits(key.reference, key.owner, key.offset, current.current),
  );
  async function save(body: Record<string, unknown>) {
    const owner = library.sessionFor(props.reference),
      reference = props.reference,
      epoch = generation,
      page = read.current();
    if (!owner || !page || busy()) return;
    setBusy(true);
    setError("");
    try {
      await editCredits(reference, owner, { ...body, revision: page.revision });
      if (alive && epoch === generation) {
        await read.refetchAfterWrite();
        props.onSaved?.();
      }
    } catch (failure) {
      if (alive && epoch === generation)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (alive && epoch === generation) setBusy(false);
    }
  }
  return (
    <Show when={library.sessionFor(props.reference)?.account.role === "admin"}>
      <CreditEditorPanel
        onToggle={setOpen}
        refresh={
          <RefreshButton
            identity={props.reference}
            busy={read.loading()}
            pending={read.pending()}
            disabled={busy()}
            onRefresh={read.refetch}
            onCancel={read.cancel}
          />
        }
      >
        <Feedback error persistent message={error() || read.error()} />
        <CreditEditorView
          page={read.current()}
          busy={busy()}
          scope={
            props.reference.startsWith("release:")
              ? "edition"
              : props.reference.startsWith("work:")
                ? "work"
                : "recording"
          }
          {...fields()}
          onDelete={(row) => {
            const page = read.current();
            if (page && !busy()) setDeleting({ row, revision: page.revision });
          }}
          onField={(key, value) => setFields((held) => ({ ...held, [key]: value }))}
          onAdd={() => {
            const value = fields();
            void save({
              action: "add",
              reference: props.reference,
              artist: value.artist,
              role: value.role,
              artist_mbid: value.mbid,
              instrument: value.instrument.trim() || null,
            });
          }}
          onOffset={setOffset}
          onExclude={(id, excluded) => void save({ action: "exclude", id, excluded })}
        />
      </CreditEditorPanel>
      <Show when={deleting()} keyed>
        {(pending) => (
          <ConfirmationDialog
            title={t("Supprimer définitivement ce crédit ?")}
            description={t(
              "Le crédit manuel de {0} sera effacé. Il ne pourra plus être rétabli avec le bouton Rétablir.",
              pending.row.artist,
            )}
            confirmLabel={t("Supprimer définitivement")}
            onCancel={() => setDeleting(undefined)}
            onConfirm={() => {
              setDeleting(undefined);
              if (pending.revision !== read.current()?.revision) {
                setError(
                  t(
                    "Les données ont changé. Actualisez puis vérifiez de nouveau l’aperçu avant de confirmer.",
                  ),
                );
                return;
              }
              void save({ action: "remove", id: pending.row.id });
            }}
          />
        )}
      </Show>
    </Show>
  );
}
