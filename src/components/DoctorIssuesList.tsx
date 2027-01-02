import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { doctorIssueAdvice } from "../library/doctor-advice";
import {
  issueLabels,
  severityLabels,
  type DoctorIssue,
  type DoctorSubject,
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

const pages = { track: "track", release: "album", artist: "artist" } as const;
const subjectHref = (subject: DoctorSubject) =>
  `#/${pages[subject.kind]}/${encodeURIComponent(subject.reference)}`;

/** Findings link to what they concern, where the file and its tags can be reached. */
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
            <Show when={issue.subjects.length}>
              <ul class="doctor-subjects">
                <For each={issue.subjects}>
                  {(subject) => (
                    <li>
                      <a class="metadata-link" href={subjectHref(subject)}>
                        {subject.name}
                      </a>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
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
            <Show when={issue.detail}>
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
