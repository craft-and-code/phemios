import { createSignal, Show, onCleanup, createEffect } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { readEditableCredits, editCredits } from "../library/library-tools";
import { CreditEditorView } from "../components/CreditEditorView";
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
      <details
        class="catalogue-relation library-tools-panel"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>{t("Corriger les crédits")}</summary>
        <div class="library-tools-actions">
          <RefreshButton
            identity={props.reference}
            busy={read.loading()}
            pending={read.pending()}
            disabled={busy()}
            onRefresh={read.refetch}
            onCancel={read.cancel}
          />
        </div>
        <Feedback error persistent message={error() || read.error()} />
        <CreditEditorView
          page={read.current()}
          busy={busy()}
          {...fields()}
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
      </details>
    </Show>
  );
}
