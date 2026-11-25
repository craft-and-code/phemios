import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import {
  doctorIssueAdvice,
  issueLabels,
  severityLabels,
  type DoctorIssue,
  type Severity,
} from "../library/doctor";
import { numberLabel } from "../library/statistics";

/** Report filters follow the findings in the main scroll container. */
export function DoctorSeverityToolbar(props: {
  severity: Severity | "";
  onSeverity: (severity: Severity | "") => void;
  refresh: JSX.Element;
}) {
  return (
    <header class="doctor-report-toolbar">
      <div class="choices" role="group" aria-label={t("Sévérité des diagnostics")}>
        <For each={["", "error", "warning", "info"] as const}>
          {(value) => (
            <button
              type="button"
              aria-pressed={props.severity === value}
              onClick={() => props.onSeverity(value)}
            >
              {t(value ? severityLabels[value] : "Tous")}
            </button>
          )}
        </For>
      </div>
      {props.refresh}
    </header>
  );
}

export function DoctorIssuesList(props: { issues: readonly DoctorIssue[] }) {
  return (
    <ul class="doctor-issues doctor-report-stack">
      <For each={props.issues}>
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
            <Show when={issue.file_count}>
              <div class="doctor-affected-files">
                <p class="muted">
                  {numberLabel(issue.file_count)} {t("fichier(s) concerné(s)")}
                </p>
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
              </div>
            </Show>
            <Show when={doctorIssueAdvice(issue) !== issue.detail && issue.detail}>
              <details class="catalogue-relation doctor-technical-detail">
                <summary>{t("Détail technique fourni par Aède")}</summary>
                <p lang="en">{issue.detail}</p>
              </details>
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}
