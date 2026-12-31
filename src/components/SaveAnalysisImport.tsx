import { analysisImportAvailability } from "../library/analysis-import-availability";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createMemo, createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { importAnalysis, isNative, requestAede } from "../platform/desktop";
import { AnalysisImportView } from "./AnalysisImportView";
import { Feedback } from "./Feedback";

/** Keep the selected report bound to the destination shown when the picker opened. */
export function SaveAnalysisImport(props: {
  source: SourceId;
  label?: string;
  owner: AccountSession;
  current: () => boolean;
  archiveFor?: string;
  disabled?: boolean | undefined;
  onSaved: () => void;
  onStatus?: (message: string, failed: boolean) => void;
}) {
  const [message, setMessage] = createSignal(""),
    [failed, setFailed] = createSignal(false);
  const owner = props.owner,
    source = props.source,
    archiveFor = props.archiveFor;
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const presenceScope = createMemo(() =>
    isNative() && archiveFor && owner.account.role === "admin" ? { reference: archiveFor } : false,
  );
  const presence = createDiagnosticRead(presenceScope, (scope, admission) =>
    analysisImportAvailability(scope.reference, source, owner, admission.current),
  );
  const unsupported = () => !!archiveFor && presence.current()?.supported === false;
  const unavailable = () =>
    !!archiveFor &&
    (presence.loading() || !presence.current()?.supported || presence.current()?.reportPresent);
  function status(value: string, error: boolean) {
    if (alive && props.current()) {
      if (props.onStatus) props.onStatus(value, error);
      else {
        setMessage(value);
        setFailed(error);
      }
    }
  }
  return (
    <Show when={isNative() && owner.account.role === "admin"}>
      <AnalysisImportView
        select={importAnalysis}
        label={props.label ?? t("Importer un rapport JSON")}
        disabled={!!props.disabled || !!unavailable()}
        folderUnavailable={presence.current()?.folderAvailable === false}
        title={
          presence.current()?.reportPresent
            ? t("Un rapport FlacCompagnon est déjà présent dans les dossiers de cet album.")
            : undefined
        }
        onError={(error) => status(error, true)}
        onDocument={async (report) => {
          if (!alive || !props.current()) return;
          status("", false);
          const engine = await requestAede<{ capabilities?: string[] }>(
            "/api/v1/status",
            {},
            "GET",
            null,
            source,
            owner,
          );
          if (!alive || !props.current()) return;
          if (
            !engine.capabilities?.includes(
              archiveFor ? "analysis_import_archive_v1" : "analysis_import_v1",
            )
          )
            throw new Error(t("Mettez à jour puis redémarrez Aède pour enregistrer ce rapport."));
          const result = await requestAede<{
            matched: number;
            moved: number;
            waiting: number;
            stale: number;
            older: number;
            archived?: boolean | null;
          }>(
            "/api/admin/v1/analysis/import",
            {},
            "POST",
            { report, ...(archiveFor ? { archive_for: archiveFor } : {}) },
            source,
            owner,
          );
          if (!alive || !props.current()) return;
          status(
            t(
              "Fichiers associés : {0} · En attente : {1} · Périmés : {2} · Résultats plus récents conservés : {3}",
              result.matched + result.moved,
              result.waiting,
              result.stale,
              result.older,
            ) +
              (result.archived === true
                ? ` · ${t("Copie du rapport enregistrée dans la CDthèque.")}`
                : result.archived === false
                  ? ` · ${t("Rapport déjà présent dans la CDthèque : aucune copie ajoutée.")}`
                  : ""),
            false,
          );
          void presence.refetchAfterWrite();
          props.onSaved();
        }}
      />
      <Feedback
        error
        persistent
        message={
          presence.error() ||
          (unsupported()
            ? t(
                "Mettez à jour puis redémarrez Aède pour vérifier les rapports présents dans les dossiers.",
              )
            : "")
        }
      />
      <Feedback message={message()} error={failed()} onClose={() => setMessage("")} />
    </Show>
  );
}
