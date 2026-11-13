import { Index, Show, type JSX } from "solid-js";
import { t, locale } from "../i18n";
import {
  diagnosticToneLabel,
  type PlaybackDiagnosticSection,
} from "../library/playback-diagnostic";
import type { lastPlaybackDiagnosticFailure } from "../library/playback-diagnostic-failure";
import "./PlaybackDiagnosticView.css";

/** Read-only report shared by the App and offline component scenarios. */
export function PlaybackDiagnosticView(props: {
  sections: readonly PlaybackDiagnosticSection[];
  controls?: JSX.Element;
  details?: JSX.Element;
  connectionTest?: JSX.Element;
  runtimeLabel?: string | undefined;
  failure?: ReturnType<typeof lastPlaybackDiagnosticFailure> | undefined;
  journalNotice?: string | undefined;
}) {
  return (
    <div class="doctor-report-stack playback-diagnostic">
      <div class="doctor-report-toolbar playback-diagnostic-toolbar">
        <div>
          <p class="muted">
            {t(
              "Les mesures du lecteur se mettent à jour pendant la lecture. Actualiser vérifie la connexion sans interrompre le son.",
            )}
          </p>
          <Show when={props.runtimeLabel}>
            <p class="muted">{props.runtimeLabel}</p>
          </Show>
        </div>
        {props.controls}
      </div>
      <nav class="doctor-report-metrics playback-diagnostic-steps" aria-label={t("Parcours audio")}>
        <Index each={props.sections}>
          {(section) => (
            <a
              class="doctor-report-card"
              href={`#playback-diagnostic-${section().id}`}
              onClick={(event) => {
                event.preventDefault();
                document
                  .getElementById(`playback-diagnostic-${section().id}`)
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              <strong>{section().title}</strong>
              <span class="playback-diagnostic-state" data-tone={section().tone}>
                {diagnosticToneLabel(section().tone)}
              </span>
            </a>
          )}
        </Index>
      </nav>
      <Index each={props.sections}>
        {(section) => (
          <section
            id={`playback-diagnostic-${section().id}`}
            class="doctor-report-card playback-diagnostic-section"
            aria-label={section().title}
          >
            <header>
              <h2>{section().title}</h2>
              <span class="playback-diagnostic-state" data-tone={section().tone}>
                {diagnosticToneLabel(section().tone)}
              </span>
            </header>
            <p>{section().summary}</p>
            <Show when={section().fields.length}>
              <dl>
                <Index each={section().fields}>
                  {(row) => (
                    <div>
                      <dt>{row().label}</dt>
                      <dd>{row().value}</dd>
                    </div>
                  )}
                </Index>
              </dl>
            </Show>
            <Show when={section().id === "connection"}>{props.connectionTest}</Show>
            <Show when={section().advice}>
              <p class="playback-diagnostic-advice">{section().advice}</p>
            </Show>
            <Show when={section().action}>
              {(action) => (
                <a
                  class="phemios-button phemios-button-secondary playback-diagnostic-action"
                  href={action().href}
                >
                  {action().label}
                </a>
              )}
            </Show>
          </section>
        )}
      </Index>
      <section class="doctor-report-card" aria-label={t("Dernier refus technique")}>
        <h2>{t("Dernier refus technique")}</h2>
        <p>
          {t(
            "Historique de cette instance de Phémios, toutes bibliothèques confondues. Un ancien refus ne signifie pas que la panne persiste.",
          )}
        </p>
        <Show when={props.journalNotice}>
          <p class="muted">{props.journalNotice}</p>
        </Show>
        <Show
          when={props.failure}
          fallback={
            <Show when={!props.journalNotice}>
              <p>{t("Aucun refus dans les derniers événements disponibles.")}</p>
            </Show>
          }
        >
          {(failure) => (
            <>
              <p>
                <time dateTime={new Date(failure().at).toISOString()}>
                  {new Date(failure().at).toLocaleString(locale())}
                </time>
                {" · "}
                <code>{failure().code}</code>
              </p>
              <p>{failure().advice}</p>
            </>
          )}
        </Show>
        <a href="#/settings/diagnostics">{t("Ouvrir le journal technique")}</a>
      </section>
      <Show when={props.details}>
        <details class="catalogue-relation">
          <summary>{t("Mesures techniques de la lecture")}</summary>
          {props.details}
        </details>
      </Show>
      <p class="muted">
        {t(
          "Ces constats décrivent le flux logiciel et les mesures du pilote ; ils ne mesurent pas le son réellement produit par le DAC.",
        )}
      </p>
    </div>
  );
}
