import { PersonalReattachments } from "./PersonalReattachments";
import { FileIntegrity } from "./FileIntegrity";
import { PlaybackDiagnostic } from "./PlaybackDiagnostic";
import { DoctorOverview } from "./DoctorOverview";
import { Icon } from "../components/Icon";
import { CreditAudit } from "./CreditAudit";
import { useViewSession } from "../navigation/ViewSession";
import { Feedback } from "../components/Feedback";
import { Pagination } from "../components/Pagination";
import { RefreshButton } from "../components/RefreshButton";
import { AccountNotice } from "../components/AccountNotice";
import { EmptyState } from "../components/EmptyState";
import { t } from "../i18n";
import { createSignal, For, Show } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { doctorIssueAdvice, issueLabels, parseDoctor, severityLabels } from "../library/doctor";
import { numberLabel } from "../library/statistics";
/** Read the existing Aède Doctor contract with severity filters and bounded pagination. */
export function DoctorPage(props: {
  report:
    "health" | "credits" | "playback" | "integrity" | "duplicates" | "reattachments" | undefined;
}) {
  const library = useLibrary(),
    [severity, setSeverity] = useViewSession().control("doctorSeverity"),
    [offset, setOffset] = createSignal(0);
  const report = createDiagnosticRead(
    () =>
      props.report === "health" && library.session()
        ? {
            session: library.session()!,
            source: library.source(),
            severity: severity(),
            offset: offset(),
          }
        : false,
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
  );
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
            <h1 class="page-title">
              {t(
                reportName() === "reattachments"
                  ? "Données à réassocier"
                  : reportName() === "health"
                    ? "État de la bibliothèque"
                    : reportName() === "credits"
                      ? "Couverture des crédits"
                      : reportName() === "integrity"
                        ? "Intégrité des fichiers"
                        : reportName() === "duplicates"
                          ? "Doublons de la bibliothèque"
                          : "Lecture et connexions",
              )}
            </h1>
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
          <header class="sticky-header doctor-report-toolbar">
            <div class="choices" aria-label={t("Sévérité des diagnostics")}>
              <button
                aria-pressed={!severity()}
                onClick={() => {
                  setOffset(0);
                  setSeverity("");
                }}
              >
                {t("Tous")}
              </button>
              <For each={["error", "warning", "info"] as const}>
                {(value) => (
                  <button
                    aria-pressed={severity() === value}
                    onClick={() => {
                      setOffset(0);
                      setSeverity(value);
                    }}
                  >
                    {t(severityLabels[value])}
                  </button>
                )}
              </For>
            </div>
            <RefreshButton
              identity={library.session()}
              label={t("Actualiser le diagnostic")}
              busy={report.loading()}
              disabled={!library.session() || (report.pending() && !report.loading())}
              onCancel={report.cancel}
              onRefresh={report.refetch}
            />
          </header>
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
                <ul class="doctor-issues doctor-report-stack">
                  <For each={ready().items}>
                    {(issue) => (
                      <li class={`doctor-report-card ${issue.severity}`}>
                        <span class="doctor-severity">{t(severityLabels[issue.severity])}</span>
                        <h2>
                          {t(
                            Object.hasOwn(issueLabels, issue.type)
                              ? issueLabels[issue.type]!
                              : "Diagnostic de la bibliothèque",
                          )}
                        </h2>
                        <p>{doctorIssueAdvice(issue)}</p>
                        <Show when={doctorIssueAdvice(issue) !== issue.detail && issue.detail}>
                          <details class="catalogue-relation doctor-technical-detail">
                            <summary>{t("Détail technique fourni par Aède")}</summary>
                            <p lang="en">{issue.detail}</p>
                          </details>
                        </Show>
                        <Show when={issue.file_count}>
                          <details>
                            <summary>
                              {numberLabel(issue.file_count)} {t("fichier(s) concerné(s)")}
                            </summary>
                            <ul>
                              <For each={issue.files}>
                                {(file) => (
                                  <li>
                                    <code>{file}</code>
                                  </li>
                                )}
                              </For>
                            </ul>
                            <Show when={issue.files_truncated}>
                              <small>{t("Aède limite cet aperçu aux 20 premiers chemins.")}</small>
                            </Show>
                          </details>
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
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
