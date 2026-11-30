import { DspDiagnostic } from "./DspDiagnostic";
import { PersonalReattachments } from "./PersonalReattachments";
import { FileIntegrity } from "./FileIntegrity";
import { PlaybackDiagnostic } from "./PlaybackDiagnostic";
import { ArtworkDiagnostic } from "./ArtworkDiagnostic";
import { ApplicationDiagnostic } from "./ApplicationDiagnostic";
import type { DoctorReport } from "../navigation/routes";
import { DoctorOverview } from "./DoctorOverview";
import { Icon } from "../components/Icon";
import { CreditAudit } from "./CreditAudit";
import { DoctorIssuesList, DoctorSeverityToolbar } from "../components/DoctorIssuesList";
import { useViewSession } from "../navigation/ViewSession";
import { Feedback } from "../components/Feedback";
import { Pagination } from "../components/Pagination";
import { RefreshButton } from "../components/RefreshButton";
import { AccountNotice } from "../components/AccountNotice";
import { EmptyState } from "../components/EmptyState";
import { t } from "../i18n";
import { batch, createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { parseDoctor, severityLabels } from "../library/doctor";
import { numberLabel } from "../library/statistics";
/** Read the existing Aède Doctor contract with severity filters and bounded pagination. */
const reportTitles: Record<DoctorReport, string> = {
  health: "État de la bibliothèque",
  credits: "Couverture des crédits",
  integrity: "Intégrité des fichiers",
  duplicates: "Doublons de la bibliothèque",
  reattachments: "Données à réassocier",
  playback: "Lecture et connexions",
  dsp: "DSP et chaîne audio",
  artwork: "Visuels de la bibliothèque",
  application: "État de l’application",
};
export function DoctorPage(props: { report: DoctorReport | undefined }) {
  const library = useLibrary(),
    [severity, setSeverity] = useViewSession().control("doctorSeverity"),
    [offset, setOffset] = createSignal(0);
  const scope = createMemo(() => {
    const session = library.session();
    const source = library.source();
    return props.report === "health" && session && library.parental.available(source)
      ? { session, source, policy: library.parental.viewScope() }
      : false;
  });
  const report = createDiagnosticRead(
    () => {
      const current = scope();
      return current && { ...current, severity: severity(), offset: offset() };
    },
    async (key) =>
      parseDoctor(
        await requestAede(
          "/api/v1/doctor",
          {
            offset: String(key.offset),
            limit: "50",
            ...(key.severity ? { severity: key.severity } : {}),
          },
          "GET",
          null,
          key.source,
          key.session,
        ),
        key.offset,
      ),
    { retainOnError: true },
  );
  createEffect(() => {
    scope();
    setOffset(0);
  });
  createEffect(() => {
    const current = report.current();
    if (current?.offset && current.offset >= current.total)
      setOffset(Math.floor(Math.max(0, current.total - 1) / 50) * 50);
  });
  return (
    <section
      class="page result-page doctor-page"
      classList={{ "doctor-index": !props.report, "doctor-report": !!props.report }}
    >
      <Show when={props.report} fallback={<DoctorOverview />}>
        {(reportName) => (
          <header class="doctor-report-heading">
            <a class="back" href="#/doctor">
              <Icon name="back" />
              {t("Retour au diagnostic")}
            </a>
            <h1 class="page-title">{t(reportTitles[reportName()])}</h1>
          </header>
        )}
      </Show>
      <Show when={props.report === "integrity" || props.report === "duplicates"}>
        <FileIntegrity duplicates={props.report === "duplicates"} />
      </Show>
      <Show when={props.report === "reattachments"}>
        <AccountNotice />
        <Show when={library.session()}>
          <PersonalReattachments />
        </Show>
      </Show>
      <Show when={props.report === "artwork"}>
        <AccountNotice />
        <ArtworkDiagnostic />
      </Show>
      <Show when={props.report === "application"}>
        <ApplicationDiagnostic />
      </Show>
      <Show when={props.report === "dsp"}>
        <DspDiagnostic />
      </Show>
      <Show when={props.report === "playback"}>
        <PlaybackDiagnostic />
      </Show>
      <Show when={props.report === "credits"}>
        <AccountNotice />
        <Show when={library.session()} keyed>
          {(_owner) => <CreditAudit />}
        </Show>
      </Show>
      <Show when={props.report === "health"}>
        <Show when={library.session()}>
          <DoctorSeverityToolbar
            severity={severity()}
            onSeverity={(value) =>
              batch(() => {
                setOffset(0);
                setSeverity(value);
              })
            }
            refresh={
              <RefreshButton
                identity={library.session()}
                label={t("Actualiser le diagnostic")}
                busy={report.loading()}
                disabled={!library.session() || (report.pending() && !report.loading())}
                onCancel={report.cancel}
                onRefresh={report.refetch}
              />
            }
          />
        </Show>
        <AccountNotice />
        <Show when={!library.session()}>
          <EmptyState icon="doctor">{t("Aucun diagnostic dans cette sélection.")}</EmptyState>
        </Show>
        <Show when={report.loading()}>
          <span class="sr-only" role="status">
            {t("Lecture des diagnostics…")}
          </span>
        </Show>
        <Show when={report.error()}>
          <Feedback error persistent message={String(report.error())} />
        </Show>
        <Show when={report.current()}>
          {(ready) => (
            <>
              <div class="doctor-report-metrics">
                <For each={["error", "warning", "info"] as const}>
                  {(value) => (
                    <div class={`doctor-report-card doctor-count ${value}`}>
                      <strong>{numberLabel(ready().summary[value])}</strong>
                      <span>{t(severityLabels[value])}</span>
                    </div>
                  )}
                </For>
              </div>
              <p class="muted">
                {numberLabel(ready().unverified_files)}{" "}
                {t("fichiers sans vérification enregistrée ·")}{" "}
                {numberLabel(ready().pending_analyses)}{" "}
                {t("analyses en attente. Les raisons détaillées sont celles d’Aède.")}{" "}
              </p>
              <Show
                when={ready().total}
                fallback={
                  <EmptyState icon="doctor">
                    {t("Aucun diagnostic dans cette sélection.")}
                  </EmptyState>
                }
              >
                <DoctorIssuesList issues={ready().items} />
                <Pagination
                  offset={offset()}
                  size={50}
                  total={ready().total}
                  count={ready().items.length}
                  busy={report.pending()}
                  onOffset={setOffset}
                />
              </Show>
            </>
          )}
        </Show>
      </Show>
    </section>
  );
}
