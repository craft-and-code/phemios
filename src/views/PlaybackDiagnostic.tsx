import { pauseForConnectionProbe } from "../library/connection-probe-playback";
import { ConnectionProbeView } from "../components/ConnectionProbeView";
import { createConnectionProbe } from "../library/connection-probe";
import { createMemo } from "solid-js";
import { PlaybackEvidence } from "../../packages/ui/PlaybackEvidence";
import { DspFeedback } from "../../packages/ui/DspFeedback";
import { PlaybackDiagnosticView } from "../components/PlaybackDiagnosticView";
import { RefreshButton } from "../components/RefreshButton";
import { Feedback } from "../components/Feedback";
import { createDspLabels } from "../components/playbackDspLabels";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createDiagnosticStream } from "../library/diagnostic-stream";
import { playbackDiagnostic } from "../library/playback-diagnostic";
import { lastPlaybackDiagnosticFailure } from "../library/playback-diagnostic-failure";
import { readPlaybackConnection } from "../library/playback-diagnostic-connection";
import { referenceSource, sourceLabel } from "../library/sources";
import { getRuntimeInfo, localStatus, diagnosticTail, requestAede } from "../platform/desktop";
import { t } from "../i18n";

/** Reuse captured-login reads and the existing player poll; never discover outputs or change playback. */
export function PlaybackDiagnostic() {
  const library = useLibrary(),
    player = library.player,
    appScope = {};
  const labels = createDspLabels();
  const runtime = createDiagnosticRead(() => appScope, getRuntimeInfo);
  const local = createDiagnosticRead(
    () => (runtime.current()?.native && library.source() === "local" ? appScope : false),
    localStatus,
  );
  const connection = createDiagnosticRead(
    () => {
      const owner = library.session(),
        source = library.source();
      return owner ? { owner, source } : false;
    },
    ({ owner, source }, admission) =>
      readPlaybackConnection(owner, source, admission.current, requestAede),
  );
  const probe = createConnectionProbe(
    () => {
      const owner = library.session(),
        source = library.source();
      return owner && source === "server" ? { owner, source } : false;
    },
    requestAede,
    () =>
      pauseForConnectionProbe({
        player,
        radio: library.radio,
        podcast: library.podcast,
        networkAudio: library.networkAudio,
      }),
  );
  const journal = createDiagnosticStream(
    () => runtime.current()?.capabilities?.includes("diagnostic_export") === true,
    diagnosticTail,
  );
  const external = createMemo(() => {
    const nativeRunning = ["playing", "connecting"].includes(player.state().status);
    if (
      library.radio.station() &&
      (!nativeRunning || ["playing", "connecting"].includes(library.radio.status()))
    )
      return { name: t("Radio"), status: library.radio.status(), error: library.radio.error() };
    if (
      library.podcast.episode() &&
      (!nativeRunning || ["playing", "connecting"].includes(library.podcast.status()))
    )
      return {
        name: t("Podcast"),
        status: library.podcast.status(),
        error: library.podcast.error(),
      };
    if (library.networkAudio.active())
      return {
        name: t("Lecteur réseau"),
        status: "playing" as const,
        error: library.networkAudio.error(),
      };
    if (player.state().device === "@hqplayer")
      return {
        name: "HQPlayer",
        status: player.state().status,
        error: player.error() || player.state().error,
      };
    return;
  });
  const nativeObserved = () => !external() && ["playing", "paused"].includes(player.state().status);
  const sections = createMemo(() => {
    const state = player.state(),
      observed = nativeObserved(),
      device = observed ? state.device : player.device();
    return playbackDiagnostic({
      source: sourceLabel(library.source()),
      session: !!library.session(),
      connection: connection.current(),
      connectionError: connection.error(),
      checking: connection.loading(),
      localRunning: local.current()?.running,
      state,
      selectedPolicy: player.device() === "@hqplayer" ? "hqplayer" : player.policy(),
      normalization: player.dsp().normalize,
      outputName:
        player.outputs().find((output) => output.id === device)?.name ??
        (!device ? t("Sortie système") : undefined),
      playbackSource: player.isCd()
        ? t("CD Audio")
        : state.reference
          ? sourceLabel(referenceSource(state.reference))
          : t("Aucune source en cours"),
      playbackError: player.error(),
      external: external(),
    });
  });
  const runtimeLabel = () => {
    const info = runtime.current();
    return info
      ? `Phémios ${info.version} · ${info.native ? t("Application native") : t("Interface web")}`
      : undefined;
  };
  const journalNotice = () =>
    journal.error() ||
    (runtime.current()?.capabilities?.includes("diagnostic_export")
      ? journal.data()
        ? journal.data()!.incomplete ||
          journal.data()!.dropped_events > 0 ||
          journal.data()!.skipped_records > 0
          ? t("Le journal est partiel : certains événements n’ont pas été conservés.")
          : undefined
        : t("Lecture du journal…")
      : t("Le journal technique n’est pas disponible dans cette version de l’interface."));
  return (
    <>
      <Feedback error persistent message={runtime.error() || local.error()} />
      <PlaybackDiagnosticView
        sections={sections()}
        runtimeLabel={runtimeLabel()}
        failure={lastPlaybackDiagnosticFailure(journal.data()?.entries ?? [])}
        journalNotice={journalNotice()}
        connectionTest={
          library.source() === "server" && library.session() ? (
            <ConnectionProbeView
              error={probe.error()}
              result={probe.result()}
              running={probe.running()}
              pending={probe.pending()}
              progress={probe.progress()}
              onRun={probe.run}
              onCancel={probe.cancel}
            />
          ) : undefined
        }
        controls={
          <RefreshButton
            label={t("Actualiser la connexion et le diagnostic")}
            identity={library.session()}
            busy={connection.loading() || local.loading()}
            pending={connection.pending() || local.pending()}
            onCancel={() => {
              connection.cancel();
              local.cancel();
            }}
            onRefresh={() =>
              Promise.allSettled([connection.refetch(), local.refetch(), journal.refresh(true)])
            }
          />
        }
        details={
          nativeObserved() && (player.state().playback_evidence || player.state().dsp_feedback) ? (
            player.state().dsp_feedback ? (
              <DspFeedback
                evidence={player.state().playback_evidence}
                value={player.state().dsp_feedback}
                label={(value) => labels()[value] ?? value}
              />
            ) : (
              <PlaybackEvidence
                value={player.state().playback_evidence}
                label={(value) => labels()[value] ?? value}
              />
            )
          ) : undefined
        }
      />
    </>
  );
}
