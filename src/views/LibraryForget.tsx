import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { libraryToolsRoot, requireLibraryTools } from "../library/library-tools";
import { parseForgetPreview, type ForgetFilter } from "../library/library-maintenance";
import type { SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { requestAede } from "../platform/desktop";
import { LibraryForgetView } from "../components/LibraryForgetView";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { Feedback } from "../components/Feedback";
export function LibraryForget(props: { source: SourceId; owner: AccountSession | undefined }) {
  const library = useLibrary(),
    [filter, setFilter] = createSignal<ForgetFilter>({ kind: "sources", pending: false }),
    [offset, setOffset] = createSignal(0),
    [providers, setProviders] = createSignal<string[]>([]),
    [requested, setRequested] = createSignal(false),
    [confirm, setConfirm] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal("");
  let alive = true,
    epoch = 0;
  onCleanup(() => {
    alive = false;
    epoch++;
  });
  const identity = createMemo(() => ({ source: props.source, owner: props.owner }));
  createEffect(() => {
    void identity();
    epoch++;
    setConfirm(false);
    setBusy(false);
    setError("");
    setMessage("");
    setRequested(false);
    setProviders([]);
    setOffset(0);
    setFilter({ kind: "sources", pending: false });
  });
  const read = createDiagnosticRead(
    () =>
      requested() && props.owner
        ? { identity: identity(), filter: filter(), offset: offset() }
        : false,
    async (key, admission) => {
      await requireLibraryTools(key.identity.source, key.identity.owner!, "library_maintenance_v1");
      if (!admission.current()) return undefined;
      const raw = await requestAede(
        libraryToolsRoot + "/forget",
        {
          kind: key.filter.kind,
          pending: String(key.filter.pending),
          offset: String(key.offset),
          ...(key.filter.source ? { source: key.filter.source } : {}),
        },
        "GET",
        null,
        key.identity.source,
        key.identity.owner,
      );
      const result = parseForgetPreview(raw, key.filter, key.offset);
      if (admission.current()) setProviders(result.providers);
      return result;
    },
  );
  async function apply() {
    const preview = read.current(),
      scope = identity(),
      ticket = epoch;
    if (!preview || !scope.owner || busy()) return;
    setConfirm(false);
    setBusy(true);
    setError("");
    try {
      const raw = await requestAede<{ applied: boolean; removed: number; scan_required: boolean }>(
        libraryToolsRoot + "/forget",
        {},
        "POST",
        { filter: preview.filter, revision: preview.revision },
        scope.source,
        scope.owner,
      );
      if (
        !raw ||
        raw.applied !== true ||
        raw.removed !== preview.total ||
        typeof raw.scan_required !== "boolean"
      )
        throw Error(t("Suppression non confirmée. Actualisez l’aperçu."));
      if (alive && ticket === epoch && identity() === scope) {
        setRequested(false);
        setMessage(t("Les données sélectionnées ont été oubliées."));
        await library.sync(scope.source);
      }
    } catch (failure) {
      if (alive && ticket === epoch) setError(String(failure));
    } finally {
      if (alive && ticket === epoch) setBusy(false);
    }
  }
  return (
    <>
      <Feedback persistent error message={error() || read.error()} />
      <Feedback persistent message={message()} />
      <LibraryForgetView
        filter={filter()}
        providers={providers()}
        preview={read.current()}
        busy={busy() || read.pending()}
        onFilter={(v) => {
          setConfirm(false);
          setFilter(v);
          setOffset(0);
        }}
        onReview={() => {
          setRequested(true);
          void read.refetch();
        }}
        onForget={() => setConfirm(true)}
        onOffset={setOffset}
      />
      <Show when={confirm() && read.current()}>
        <ConfirmationDialog
          title={t("Oublier les données sélectionnées ?")}
          description={`${read.current()!.total} ${t("élément(s) seront supprimés du moteur. Cette opération demande une sauvegarde pour être annulée. Les fichiers audio restent intacts.")}`}
          confirmLabel={t("Oublier ces données")}
          onConfirm={apply}
          onCancel={() => setConfirm(false)}
        />
      </Show>
    </>
  );
}
