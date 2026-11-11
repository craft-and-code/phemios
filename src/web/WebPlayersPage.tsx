import { readExportSelection } from "../library/export-selection";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { webMode } from "./runtime";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { QueueAdd } from "../components/QueueAdd";
import { TransferSelection } from "../components/TransferSelection";
import { StickyHeader } from "../components/StickyHeader";
import { Feedback } from "../components/Feedback";
import { ActionButton } from "../components/ActionButton";
import { addTransferSelection } from "../library/transfers";
import type { PlayableSelection } from "../library/playback-selection";
import { copyToWebFolder, folderPicker, type WebFolder } from "./folder-copy";
import { t } from "../i18n";
/** Explicit mounted-folder copying uses the shared selection and Aède original-export contract. */
export function WebPlayersPage() {
  const library = useLibrary(),
    [rows, setRows] = createSignal<PlayableSelection[]>([]),
    [folder, setFolder] = createSignal<WebFolder>(),
    [busy, setBusy] = createSignal(false),
    [done, setDone] = createSignal(0),
    [includeExcluded, setIncludeExcluded] = createSignal(false),
    [total, setTotal] = createSignal(0),
    [error, setError] = createSignal("");
  const owner = createMemo(() => library.serverSession());
  const visibleSelection = createDiagnosticRead(
    () => (rows().length ? { rows: rows(), include: includeExcluded(), owner: owner() } : false),
    (held, admission) =>
      webMode() === "demo"
        ? Promise.resolve([...held.rows])
        : readExportSelection(held.rows, held.include, () => held.owner, admission.current),
  );
  let controller: AbortController | undefined,
    alive = true,
    generation = 0;
  createEffect(() => {
    owner();
    generation++;
    controller?.abort();
    setRows([]);
    setIncludeExcluded(false);
    setTotal(0);
    setFolder(undefined);
    setError("");
    setDone(0);
    setBusy(false);
  });
  onCleanup(() => {
    alive = false;
    generation++;
    controller?.abort();
  });
  async function choose() {
    const epoch = generation;
    try {
      const picker = folderPicker();
      if (!picker) return;
      const value = await picker.call(window, { mode: "readwrite" });
      if (alive && epoch === generation) {
        setFolder(value);
        setError("");
        setDone(0);
      }
    } catch (failure) {
      if (
        alive &&
        epoch === generation &&
        !(failure instanceof DOMException && failure.name === "AbortError")
      )
        setError(String(failure));
    }
  }
  async function start() {
    const target = folder(),
      epoch = generation;
    if (!target || !rows().length || busy()) return;
    controller = new AbortController();
    const localSignal = controller.signal;
    setBusy(true);
    setError("");
    setDone(0);
    let signal = localSignal;
    try {
      const bridge = await import("./bridge");
      signal = bridge.webTransferSignal(localSignal);
      if (!alive || epoch !== generation) return;
      const include = includeExcluded();
      let references = rows().map((row) => row.reference);
      if (webMode() !== "demo") {
        const selection = await readExportSelection(
          rows(),
          include,
          () => owner(),
          () => alive && epoch === generation && !signal.aborted,
        );
        if (!selection) return;
        references = selection.map((row) => row.reference);
      }
      if (!references.length) throw Error(t("Toutes les pistes sélectionnées sont exclues."));
      setTotal(references.length);
      await copyToWebFolder({
        folder: target,
        references,
        signal,
        read: (reference, signal) => bridge.webOriginal(reference, signal, !include),
        progress: setDone,
      });
    } catch (failure) {
      if (alive && epoch === generation)
        setError(signal.aborted ? t("Transfert arrêté.") : String(failure));
    } finally {
      if (alive && epoch === generation) setBusy(false);
    }
  }
  return (
    <section class="page result-page players-page">
      <StickyHeader>
        <div class="page-heading">
          <span>{t("Lecteurs externes")}</span>
        </div>
      </StickyHeader>
      <div class="transfer-workspace">
        <QueueAdd
          disabled={busy()}
          onSelect={(added) => {
            setRows((held) => addTransferSelection(held, added));
            setDone(0);
          }}
        />
        <Feedback error persistent message={visibleSelection.error()} />
        <TransferSelection
          onClear={() => {
            setRows([]);
            setDone(0);
          }}
          loading={visibleSelection.loading()}
          rows={visibleSelection.current() ?? []}
          disabled={busy()}
          onRemove={(reference) => {
            setRows((held) => held.filter((row) => row.reference !== reference));
            setDone(0);
          }}
        />
      </div>
      <section class="settings-card">
        <h2>{t("Périphérique de destination")}</h2>
        <p>
          {t(
            "Copie des originaux dans un dossier choisi, y compris un disque USB monté. Un nouveau sous-dossier est créé à chaque transfert ; les fichiers existants sont conservés.",
          )}
        </p>
        <Show
          when={folderPicker()}
          fallback={
            <p class="notice">
              {t(
                "Ce navigateur ne permet pas l’écriture dans un dossier. Utilisez un navigateur compatible avec File System Access ou l’application desktop.",
              )}
            </p>
          }
        >
          <div class="settings-actions">
            <button disabled={busy()} onClick={() => void choose()}>
              {t("Choisir un dossier")}
            </button>
            <span>{folder()?.name}</span>
            <button
              disabled={busy() || !folder()}
              onClick={() => {
                setFolder(undefined);
                setDone(0);
              }}
            >
              {t("Retirer")}
            </button>
          </div>
        </Show>
        <CheckboxRow
          disabled={busy()}
          checked={includeExcluded()}
          onChange={(event) => setIncludeExcluded(event.currentTarget.checked)}
        >
          {t("Inclure les pistes exclues")}
        </CheckboxRow>
        <div class="settings-actions">
          <ActionButton
            disabled={!folder() || !rows().length || busy()}
            busy={busy()}
            onClick={() => void start()}
          >
            {t("Lancer la copie")}
          </ActionButton>
          <button disabled={!busy()} onClick={() => controller?.abort()}>
            {t("Arrêter")}
          </button>
          <span>
            {done()} / {total() || rows().length}
          </span>
        </div>
        <Show when={error()}>
          <Feedback error message={error()} persistent />
        </Show>
        <p class="muted">
          {t("La conversion, MTP, les iPod Apple et l’éjection nécessitent l’application desktop.")}
        </p>
      </section>
    </section>
  );
}
