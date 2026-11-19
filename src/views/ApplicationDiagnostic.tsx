import { SystemStatusView } from "../components/SystemStatusView";
import {
  readSupportLibrary,
  supportHostFacts,
  supportPlayback,
  supportReceiver,
} from "../library/support-report";
import { createResource } from "solid-js";
import { DiagnosticControls } from "../components/DiagnosticControls";
import { ApplicationStatusView } from "../components/ApplicationStatusView";
import { RefreshButton } from "../components/RefreshButton";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import { sourceLabel } from "../library/sources";
import { createDiagnosticExport } from "../library/diagnostic-export";
import { createDiagnosticStream } from "../library/diagnostic-stream";
import {
  diagnosticStatus,
  diagnosticExport,
  diagnosticClear,
  diagnosticTail,
  getRuntimeInfo,
  requestAede,
  supportHost,
} from "../platform/desktop";
import { copyText } from "../platform/clipboard";
import { t } from "../i18n";
/** Read the selected engine independently of the device-wide process journal. */
export function ApplicationDiagnostic() {
  const library = useLibrary();
  const [runtime] = createResource(getRuntimeInfo);
  const hostScope = {};
  const hostAvailable = () =>
    !runtime.error && runtime.latest?.capabilities?.includes("support_host_v1") === true;
  const host = createDiagnosticRead(
    () => (hostAvailable() ? hostScope : false),
    async () => supportHostFacts(await supportHost()),
  );
  const connection = createDiagnosticRead(
    () => {
      const owner = library.session();
      const source = library.source();
      return owner && !library.demo && library.parental.available(source)
        ? { owner, source, policy: library.parental.viewScope() }
        : false;
    },
    ({ owner, source }, admission) =>
      readSupportLibrary(owner, source, admission.current, requestAede),
  );
  const [journal, { refetch }] = createResource(
    () => !runtime.error && runtime.latest?.capabilities?.includes("diagnostic_export") === true,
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
    () => !journal.error && journal.latest?.available === true,
    diagnosticTail,
    actions.busy,
  );
  const journalInfo = () => (journal.error ? undefined : journal.latest);
  return (
    <div class="doctor-report-stack doctor-application">
      <ApplicationStatusView
        runtime={runtime.error ? undefined : runtime.latest}
        runtimeError={String(runtime.error ?? "")}
        source={library.session() && !library.demo ? sourceLabel(library.source()) : undefined}
        role={library.session()?.account.role}
        connection={connection.current()?.status}
        checking={connection.loading()}
        connectionError={connection.error()}
        lastSync={library.lastSynchronizedAt(library.source())}
        refresh={
          <RefreshButton
            label={t("Actualiser l’état de l’application")}
            identity={library.session()}
            busy={connection.loading()}
            pending={connection.pending()}
            onCancel={connection.cancel}
            onRefresh={() => {
              void connection.refetch();
              void host.refetch();
            }}
          />
        }
      />
      <SystemStatusView
        host={host.current()}
        summary={connection.current()?.summary}
        libraryChecking={connection.loading()}
        database={
          connection.current()?.database ?? (connection.error() ? "unavailable" : undefined)
        }
        analysis={connection.current()?.analysis}
        storage={connection.current()?.status?.storage}
        playback={supportPlayback(library.player.nativeState(), library.player.policy())}
        receiver={supportReceiver(
          library.networkAudio.run()?.status,
          library.networkAudio.runDevice()?.protocol,
        )}
        radio={library.radio.status()}
        podcast={library.podcast.status()}
        refreshing={host.loading() || connection.loading()}
        canRefresh={hostAvailable() || (!!library.session() && !library.demo)}
        pending={host.pending() || connection.pending()}
        onCancel={() => {
          host.cancel();
          connection.cancel();
        }}
        hostError={host.error()}
        onRefresh={() => Promise.all([host.refetch(), connection.refetch()])}
      />
      <DiagnosticControls
        available={journalInfo()?.available === true}
        incomplete={
          stream.data()?.incomplete === true ||
          (stream.data()?.dropped_events ?? journalInfo()?.dropped ?? 0) > 0 ||
          journalInfo()?.incomplete === true
        }
        busy={actions.busy()}
        action={actions.action()}
        text={stream.text()}
        live={stream.live()}
        onLiveChange={stream.setLive}
        error={
          actions.error() ||
          stream.error() ||
          t(journalInfo()?.error ?? "") ||
          (journal.error ? String(journal.error) : "")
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
