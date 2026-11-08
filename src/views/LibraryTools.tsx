import { LibraryForget } from "./LibraryForget";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { LibraryToolsView } from "../components/LibraryToolsView";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { Feedback } from "../components/Feedback";
import { RefreshButton } from "../components/RefreshButton";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  requireLibraryTools,
  libraryToolsRoot,
  parseMerges,
  parseDocumentPreview,
  type DocumentPreview,
} from "../library/library-tools";
import {
  exportLibraryDocument,
  previewLibraryDocument,
  applyLibraryDocument,
  cancelLibraryDocument,
  requestAede,
} from "../platform/desktop";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { useLibrary } from "../library/context";
/** Administrator operations retain source/account and explicit consent across native dialogs and queued work. */
export function LibraryTools(props: { source: SourceId; owner: AccountSession | undefined }) {
  const library = useLibrary(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [preview, setPreview] = createSignal<DocumentPreview | null>(null),
    [confirm, setConfirm] = createSignal(false),
    [names, setNames] = createSignal({ spelling: "", filedAs: "" }),
    [format, setFormat] = createSignal("catalog");
  let alive = true,
    sequence = 0;
  onCleanup(() => {
    cancelPreview();
    alive = false;
    sequence++;
  });
  createEffect(() => {
    void props.source;
    void props.owner;
    sequence++;
    setBusy(false);
    setError("");
    setMessage("");
    setPreview(null);
    setConfirm(false);
    setNames({ spelling: "", filedAs: "" });
  });
  function cancelPreview() {
    const held = preview(),
      owner = props.owner,
      source = props.source;
    setPreview(null);
    if (held && owner) void cancelLibraryDocument(source, owner, held.ticket).catch(() => {});
  }
  const read = createDiagnosticRead(
    () =>
      props.owner?.account.role === "admin" ? { source: props.source, owner: props.owner } : false,
    async (key) => {
      await requireLibraryTools(key.source, key.owner);
      return parseMerges(
        await requestAede(
          `${libraryToolsRoot}/artist-merges`,
          {},
          "GET",
          null,
          key.source,
          key.owner,
        ),
      );
    },
  );
  async function act(
    work: (source: SourceId, owner: AccountSession, current: () => boolean) => Promise<void>,
  ) {
    const owner = props.owner,
      source = props.source,
      ticket = sequence;
    if (!owner || busy()) return;
    const current = () =>
      alive && sequence === ticket && props.owner === owner && props.source === source;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work(source, owner, current);
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function merge(spelling: string, filed_as?: string) {
    const page = read.current();
    if (!page) return;
    await act(async (source, owner, current) => {
      const result = await requestAede<{ saved?: boolean }>(
        `${libraryToolsRoot}/artist-merges`,
        {},
        "POST",
        filed_as === undefined
          ? { action: "remove", spelling, revision: page.revision }
          : { action: "set", spelling, filed_as, revision: page.revision },
        source,
        owner,
      );
      if (result.saved !== true) throw Error(t("Réponse d’administration Aède invalide."));
      if (current()) {
        setMessage(t("Règle enregistrée. Lancez un scan pour mettre à jour le classement."));
        await read.refetchAfterWrite();
      }
    });
  }
  function examine(kind: DocumentPreview["kind"]) {
    void act(async (source, owner, current) => {
      cancelPreview();
      const answer = parseDocumentPreview(await previewLibraryDocument(source, owner, kind));
      if (answer && answer.kind !== kind) throw Error(t("Réponse d’administration Aède invalide."));
      if (current()) setPreview(answer);
      else if (answer) void cancelLibraryDocument(source, owner, answer.ticket).catch(() => {});
    });
  }
  function apply() {
    const held = preview();
    if (!held) return;
    setConfirm(false);
    void act(async (source, owner, current) => {
      setPreview(null);
      const answer = (await applyLibraryDocument(source, owner, held.ticket)) as {
        applied?: boolean;
        reconnect_required?: boolean;
      };
      if (!answer || answer.applied !== true || typeof answer.reconnect_required !== "boolean")
        throw Error(t("Application du document non confirmée. Consultez le diagnostic."));
      if (current()) {
        if (answer.reconnect_required) {
          setMessage(
            t(
              "Restauration terminée. Les anciennes sessions sont invalidées : reconnectez cette bibliothèque. Pour le moteur local, désactivez-le puis redémarrez-le.",
            ),
          );
        } else {
          setMessage(t("Document appliqué par Aède."));
          await read.refetchAfterWrite();
          await library.sync(source);
        }
      }
    });
  }
  return (
    <Show when={props.owner?.account.role === "admin"}>
      <details class="catalogue-relation library-tools-panel">
        <summary>{t("Administration de la bibliothèque")}</summary>
        <div class="library-tools-actions">
          <RefreshButton
            identity={props.owner}
            busy={read.loading()}
            pending={read.pending()}
            disabled={busy()}
            onRefresh={read.refetch}
            onCancel={read.cancel}
          />
        </div>
        <Feedback error persistent message={error() || read.error()} />
        <Feedback persistent message={message()} />
        <Show when={read.current()}>
          <LibraryToolsView
            busy={busy()}
            merges={read.current()}
            {...names()}
            format={format()}
            preview={preview()}
            onName={(key, value) => setNames((previous) => ({ ...previous, [key]: value }))}
            onFormat={setFormat}
            onMerge={() => merge(names().spelling, names().filedAs)}
            onRemove={(spelling) => merge(spelling)}
            onExport={(kind) =>
              act(async (source, owner, current) => {
                if ((await exportLibraryDocument(source, owner, kind)) && current())
                  setMessage(t("Document exporté."));
              })
            }
            onPreview={examine}
            onApply={() => setConfirm(true)}
            onCancel={cancelPreview}
          />
        </Show>
        <LibraryForget source={props.source} owner={props.owner} />
        <Show when={confirm() && preview()}>
          <ConfirmationDialog
            title={t("Confirmer l’application du document")}
            description={
              preview()?.kind === "backup"
                ? t(
                    "Les données indiquées seront remplacées. Conservez une sauvegarde actuelle avant de restaurer. Les fichiers audio restent intacts.",
                  )
                : t(
                    "Les sources et décisions indiquées seront importées dans cette bibliothèque. Les étiquettes des fichiers audio restent intactes.",
                  )
            }
            confirmLabel={t("Confirmer")}
            onConfirm={apply}
            onCancel={() => setConfirm(false)}
          />
        </Show>
      </details>
    </Show>
  );
}
