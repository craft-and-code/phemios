import { For, Show } from "solid-js";
import { AccountNotice } from "../components/AccountNotice";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { readCreditAudit } from "../library/credit-audit";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { severityLabels } from "../library/doctor";
import { numberLabel, parseDiagnosis } from "../library/statistics";
import { requestAede } from "../platform/desktop";

/** The index requests only enough of each report to display its catalogue totals. */
export function DoctorOverview() {
  const library = useLibrary();
  const scope = () => {
    const owner = library.session(),
      source = library.source();
    return owner && library.parental.available(source)
      ? { owner, source, policy: library.parental.viewScope() }
      : false;
  };
  const health = createDiagnosticRead(scope, async ({ owner, source }) =>
    parseDiagnosis(await requestAede("/api/v1/doctor", { limit: "1" }, "GET", null, source, owner)),
  );
  const credits = createDiagnosticRead(scope, ({ owner, source }, admission) =>
    readCreditAudit(owner, source, admission.current, { limit: 1 }),
  );

  return (
    <div class="doctor-overview">
      <h1>{t("Diagnostic")}</h1>
      <AccountNotice />
      <section class="doctor-overview-card">
        <h2>{t("État de la bibliothèque")}</h2>
        <p>
          {t(
            "Consultez les problèmes détectés, les fichiers à vérifier et les analyses en attente.",
          )}
        </p>
        <Show when={health.current()}>
          {(summary) => (
            <dl>
              <For each={["error", "warning", "info"] as const}>
                {(severity) => (
                  <div>
                    <dt>{t(severityLabels[severity])}</dt>
                    <dd>{numberLabel(summary().summary[severity])}</dd>
                  </div>
                )}
              </For>
            </dl>
          )}
        </Show>
        <Feedback error persistent message={health.error()} />
        <a href="#/doctor/health" aria-label={t("Voir le rapport sur l’état de la bibliothèque")}>
          {t("Voir le rapport")}
        </a>
      </section>
      <section class="doctor-overview-card">
        <h2>{t("Couverture des crédits")}</h2>
        <p>
          {t(
            "Vérifiez les crédits d’enregistrement et d’édition dans la bibliothèque sélectionnée.",
          )}
        </p>
        <Show when={credits.current()}>
          {(summary) => (
            <dl>
              <div>
                <dt>{t("Enregistrements avec crédits")}</dt>
                <dd>
                  {numberLabel(summary().recordings.credited)} /{" "}
                  {numberLabel(summary().recordings.total)}
                </dd>
              </div>
              <div>
                <dt>{t("Éditions avec crédits")}</dt>
                <dd>
                  {numberLabel(summary().editions.credited)} /{" "}
                  {numberLabel(summary().editions.total)}
                </dd>
              </div>
            </dl>
          )}
        </Show>
        <Feedback error persistent message={credits.error()} />
        <a href="#/doctor/credits" aria-label={t("Voir le rapport sur la couverture des crédits")}>
          {t("Voir le rapport")}
        </a>
      </section>
      <Show when={library.session()?.account.role === "admin"}>
        <section class="doctor-overview-card">
          <h2>{t("Intégrité des fichiers")}</h2>
          <p>
            {t(
              "Conservez les références SHA-256 et retrouvez les fichiers modifiés, absents ou illisibles.",
            )}
          </p>
          <a href="#/doctor/integrity">{t("Voir le rapport")}</a>
        </section>
        <section class="doctor-overview-card">
          <h2>{t("Doublons de la bibliothèque")}</h2>
          <p>
            {t(
              "Distinguez fichiers identiques, audio PCM identique et empreintes acoustiques communes.",
            )}
          </p>
          <a href="#/doctor/duplicates">{t("Voir le rapport")}</a>
        </section>
      </Show>
      <section class="doctor-overview-card">
        <h2>{t("Données à réassocier")}</h2>
        <p>
          {t(
            "Retrouvez les données personnelles dont le fichier ou la fiche a disparu, puis choisissez explicitement leur destination.",
          )}
        </p>
        <a href="#/doctor/reattachments">{t("Voir le rapport")}</a>
      </section>
      <section class="doctor-overview-card">
        <h2>{t("Lecture et connexions")}</h2>
        <p>
          {t(
            "Vérifiez la connexion à Aède, le parcours audio, les tampons et les derniers refus techniques.",
          )}
        </p>
        <a href="#/doctor/playback" aria-label={t("Voir le rapport de lecture et connexions")}>
          {t("Voir le rapport")}
        </a>
      </section>
    </div>
  );
}
