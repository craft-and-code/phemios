import { createResource } from "solid-js";
import { SupportForm } from "../components/SupportForm";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  supportActivePlayback,
  supportReceiver,
  supportOutputRoute,
  readSupportLibrary,
  supportHostFacts,
  supportJournal,
  supportPlayback,
  supportVersions,
} from "../library/support-report";
import {
  diagnosticTail,
  getRuntimeInfo,
  requestAede,
  sendSupportTicket,
  saveSupportReport,
  supportHost,
} from "../platform/desktop";
import { webDownload } from "../web/files";

function relayUrl(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !url.port &&
      url.pathname === "/ticket"
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function SupportPage() {
  const library = useLibrary();
  const [runtime] = createResource(getRuntimeInfo);
  const webRelay = relayUrl(import.meta.env.VITE_PHEMIOS_SUPPORT_URL);
  const report = createDiagnosticRead(
    () =>
      !runtime.loading && {
        runtime: runtime.error ? undefined : runtime.latest,
        local: library.localSession(),
        server: library.serverSession(),
        policy: library.parental.viewScope(),
      },
    async ({ runtime, local, server }, { current }) => {
      const state = library.player.nativeState();
      const playback = supportPlayback(state, library.player.policy());
      const receiver = supportReceiver(
        library.networkAudio.run()?.status,
        library.networkAudio.runDevice()?.protocol,
        library.networkAudio.run()?.failure,
      );
      const outputRoute = supportOutputRoute(state, library.player.outputs());
      const activePlayback = supportActivePlayback(
        playback.status,
        library.radio.status(),
        library.podcast.status(),
        receiver,
      );
      const engines = Promise.all(
        (["local", "server"] as const).map(async (source) => {
          const owner = source === "local" ? local : server;
          if (library.demo || !owner) return { source, connection: "not_connected" };
          try {
            const health = await readSupportLibrary(owner, source, current, requestAede);
            if (!health || !current()) return { source, connection: "retired" };
            return {
              source,
              connection: "ok",
              api: health.status.api,
              versions: health.status.versions,
              catalogLoaded: health.status.catalogLoaded,
              storage: health.status.storage,
              summary: health.summary,
              database: health.database,
              analysis: health.analysis,
              indexedBrowse: !!library.publicSnapshot(source)?.catalogueOnDemand,
              lastSync: library.lastSynchronizedAt(source),
            };
          } catch {
            return { source, connection: "unavailable", database: "unavailable" };
          }
        }),
      );
      const [host, journal, libraries] = await Promise.all([
        runtime?.capabilities?.includes("support_host_v1")
          ? supportHost()
              .then(supportHostFacts)
              .catch(() => undefined)
          : undefined,
        runtime?.capabilities?.includes("diagnostic_export")
          ? diagnosticTail()
              .then(supportJournal)
              .catch(() => ({ state: "unavailable" }))
          : { state: "unsupported" },
        engines,
      ]);
      return JSON.stringify(
        {
          schema: 1,
          capturedAt: new Date().toISOString(),
          mode: runtime?.native ? "desktop" : "web",
          versions: runtime && supportVersions(runtime),
          host: host ?? { logicalCpus: navigator.hardwareConcurrency },
          libraries,
          playback: { ...playback, active: activePlayback, receiver, outputRoute },
          journal,
        },
        undefined,
        2,
      );
    },
  );
  return (
    <SupportForm
      ready={!report.pending() && !!report.current()}
      reportFailed={!!report.error()}
      report={report.current() ?? ""}
      refresh={() => void report.refetch()}
      download={async (body) => {
        if (!runtime.error && runtime.latest?.capabilities?.includes("support_host_v1")) {
          return saveSupportReport(body);
        }
        webDownload(body, "phemios-support.json", "application/json");
        return true;
      }}
      canSend={
        !runtime.loading &&
        !runtime.error &&
        (runtime.latest?.native ? !!runtime.latest.supportAvailable : !!webRelay)
      }
      send={async (body) => {
        if (runtime.latest?.native) return sendSupportTicket(body);
        if (!webRelay) throw new Error(t("L’envoi au support n’est pas configuré."));
        const response = await fetch(webRelay, {
          method: "POST",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(25_000),
          headers: { "Content-Type": "application/json" },
          body,
        }).catch(() => undefined);
        if (response?.status === 429)
          throw new Error(t("Trop de demandes. Réessayez dans une minute."));
        if (!response?.ok)
          throw new Error(t("Envoi du ticket indisponible. Réessayez ou téléchargez le rapport."));
        const receipt: unknown = await response.json().catch(() => undefined);
        if (
          !receipt ||
          (receipt as { id?: unknown }).id !== (JSON.parse(body) as { id: string }).id
        )
          throw new Error(t("Accusé de réception du support invalide."));
      }}
    />
  );
}
