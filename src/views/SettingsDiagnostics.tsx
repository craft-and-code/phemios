import { createResource } from "solid-js";
import { DiagnosticControls } from "../components/DiagnosticControls";
import { createDiagnosticExport } from "../library/diagnostic-export";
import { createDiagnosticStream } from "../library/diagnostic-stream";
import {
  diagnosticStatus,
  diagnosticExport,
  diagnosticClear,
  diagnosticTail,
  getRuntimeInfo,
} from "../platform/desktop";
import { copyText } from "../platform/clipboard";
import { t } from "../i18n";
/** One native process journal, independent of the selected library/account. */
export function SettingsDiagnostics() {
  const [runtime] = createResource(getRuntimeInfo);
  const [journal, { refetch }] = createResource(
    () => (runtime()?.capabilities?.includes("diagnostic_export") ? true : false),
    diagnosticStatus,
  );
  let stream!: ReturnType<typeof createDiagnosticStream>;
  const actions = createDiagnosticExport({
    export: diagnosticExport,
    copy: () => copyText(Promise.resolve(stream.text())),
    clear: async () => {
      await stream.retirePending();
      await diagnosticClear();
      stream.reset();
      await stream.refresh(true);
      await refetch();
    },
  });
  stream = createDiagnosticStream(
    () => journal()?.available === true,
    diagnosticTail,
    actions.busy,
  );
  return (
    <div class="settings-credits">
      <DiagnosticControls
        available={journal()?.available === true}
        incomplete={
          stream.data()?.incomplete === true ||
          (stream.data()?.dropped_events ?? journal()?.dropped ?? 0) > 0 ||
          journal()?.incomplete === true
        }
        busy={actions.busy()}
        action={actions.action()}
        text={stream.text()}
        live={stream.live()}
        onLiveChange={stream.setLive}
        error={
          actions.error() ||
          stream.error() ||
          (journal()?.error ? t(journal()!.error!) : "") ||
          (journal.error ? String(journal.error) : "") ||
          (runtime.error ? String(runtime.error) : "")
        }
        message={
          actions.result() === "saved"
            ? t("Diagnostic enregistré.")
            : actions.result() === "cleared"
              ? t("Journal effacé.")
              : actions.result() === "copied"
                ? t("Texte copié.")
                : ""
        }
        onExport={() => void actions.export()}
        onClear={() => void actions.clear()}
        onCopy={() => void actions.copy()}
      />
    </div>
  );
}
