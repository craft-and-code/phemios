import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { CatalogueDisclosure } from "../components/CatalogueDisclosure";
import { DiscNamesView } from "../components/DiscNamesView";
import { Feedback } from "../components/Feedback";
import "../components/LibraryTools.css";
import { PageLoader } from "../components/PageLoader";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  discNameTooLong,
  discYearInvalid,
  readDiscNames,
  saveDiscNames,
  type DiscNames,
} from "../library/disc-names";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";

/** Name the tracks of a disc that cannot be tagged. Saving starts the scan that applies the names. */
export function DiscNamesEditor(props: { reference: string }) {
  const library = useLibrary();
  const [open, setOpen] = createSignal(false);
  const [draft, setDraft] = createSignal<DiscNames>();
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal({ message: "", failed: false });
  const scope = createMemo(() => {
    const owner = library.sessionFor(props.reference);
    return owner?.account.role === "admin" ? { reference: props.reference, owner } : undefined;
  });
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(
    on(scope, () => {
      setDraft(undefined);
      setBusy(false);
      setResult({ message: "", failed: false });
    }),
  );
  const read = createDiagnosticRead(
    () => (open() && scope()) || false,
    (held, admission) => readDiscNames(held.reference, held.owner, admission.current),
  );
  const names = () => draft() ?? read.current();
  async function save() {
    const held = scope(),
      entered = draft();
    if (!held || !entered || busy()) return;
    const current = () => alive && scope() === held;
    setBusy(true);
    setResult({ message: "", failed: false });
    let saved = false;
    try {
      saved = await saveDiscNames(entered, held.owner);
      if (!current()) return;
      const source = referenceSource(held.reference);
      if (saved)
        await library.scans.start(source, (owner) =>
          requestAede("/api/admin/v1/scan", {}, "POST", {}, source, owner),
        );
      if (!current()) return;
      setResult({
        message: t(
          "Noms enregistrés. Après le scan, retrouvez cet album sous son nouveau nom dans Albums.",
        ),
        failed: false,
      });
      await read.refetchAfterWrite();
      if (current()) setDraft(undefined);
    } catch (failure) {
      if (!current()) return;
      const reason = failure instanceof Error ? failure.message : String(failure);
      setResult({
        message: saved ? t("Noms enregistrés, mais le scan n’a pas démarré : {0}", reason) : reason,
        failed: true,
      });
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <Show when={scope()}>
      <CatalogueDisclosure
        class="library-tools-panel"
        heading={<span>{t("Nommer les pistes du disque")}</span>}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <Feedback error persistent message={read.error()} />
        <Feedback
          message={result().message}
          error={result().failed}
          persistent={result().failed}
          onClose={() => setResult({ message: "", failed: false })}
        />
        <Show
          when={names()}
          fallback={
            <Show when={read.loading()}>
              <PageLoader inline label={t("Chargement des pistes…")} />
            </Show>
          }
        >
          {(ready) => (
            <DiscNamesView
              names={ready()}
              busy={busy()}
              changed={!!draft()}
              tooLong={discNameTooLong(ready())}
              yearInvalid={discYearInvalid(ready())}
              onChange={setDraft}
              onSave={() => void save()}
            />
          )}
        </Show>
      </CatalogueDisclosure>
    </Show>
  );
}
