import { createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { importAnalysis, isNative, requestAede } from "../platform/desktop";
import { AnalysisImportView } from "./AnalysisImportView";
import { Feedback } from "./Feedback";

/** Keep the selected report bound to the destination shown when the picker opened. */
export function SaveAnalysisImport(props: {
  source: SourceId;
  owner: AccountSession;
  current: () => boolean;
  onSaved: () => void;
  onStatus?: (message: string, failed: boolean) => void;
}) {
  const [message, setMessage] = createSignal(""),
    [failed, setFailed] = createSignal(false);
  const owner = props.owner,
    source = props.source;
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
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
        label={t("Importer un rapport JSON")}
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
          if (!engine.capabilities?.includes("analysis_import_v1"))
            throw new Error(t("Mettez à jour puis redémarrez Aède pour enregistrer ce rapport."));
          const result = await requestAede<{
            matched: number;
            moved: number;
            waiting: number;
            stale: number;
            older: number;
          }>("/api/admin/v1/analysis/import", {}, "POST", { report }, source, owner);
          if (!alive || !props.current()) return;
          status(
            t(
              "Fichiers associés : {0} · En attente : {1} · Périmés : {2} · Résultats plus récents conservés : {3}",
              result.matched + result.moved,
              result.waiting,
              result.stale,
              result.older,
            ),
            false,
          );
          props.onSaved();
        }}
      />
      <Feedback message={message()} error={failed()} onClose={() => setMessage("")} />
    </Show>
  );
}
