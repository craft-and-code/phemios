import { Feedback } from "./Feedback";
import { Show } from "solid-js";
import { t, locale } from "../i18n";
import { ActionButton } from "./ActionButton";
import { CONNECTION_PROBE_SAMPLES, type ConnectionProbeResult } from "../library/connection-probe";

/** Present application round trips; never equate a short successful sample with guaranteed audio delivery. */
export function ConnectionProbeView(props: {
  result?: ConnectionProbeResult | undefined;
  error?: string | undefined;
  running: boolean;
  pending: boolean;
  progress: number;
  onRun: () => unknown;
  onCancel: () => void;
}) {
  const ms = (value: number) =>
    `${value.toLocaleString(locale(), { maximumFractionDigits: 1 })} ms`;
  return (
    <div class="doctor-report-stack connection-probe">
      <div class="doctor-report-toolbar connection-probe-heading">
        <h3>{t("Test de la connexion réseau")}</h3>
        <ActionButton
          icon={props.running ? "stop" : "graph"}
          disabled={props.pending && !props.running}
          onClick={() => (props.running ? props.onCancel() : props.onRun())}
        >
          {props.running ? t("Arrêter le test") : t("Tester la connexion")}
        </ActionButton>
      </div>
      <p>
        {t(
          "La lecture en cours sera mise en pause pendant le test, puis reprise automatiquement si vous n’avez pas changé la lecture. Une radio reprend son flux en direct.",
        )}
      </p>
      <Show when={props.error}>
        <Feedback error message={props.error ?? ""} />
      </Show>
      <Show when={props.running}>
        <p role="status">
          {t("Requêtes terminées")} : {props.progress} / {CONNECTION_PROBE_SAMPLES}
        </p>
        <progress
          max={CONNECTION_PROBE_SAMPLES}
          value={props.progress}
          aria-label={t("Progression du test réseau")}
        />
      </Show>
      <Show when={props.pending && !props.running}>
        <p role="status">{t("Test arrêté ; attente de la requête déjà envoyée.")}</p>
      </Show>
      <Show when={props.result}>
        {(result) => (
          <>
            <p class="playback-diagnostic-state" data-tone={result().failures ? "warning" : "ok"}>
              {result().failures
                ? t("Des requêtes ont échoué pendant le test.")
                : t("Toutes les requêtes envoyées ont réussi.")}
            </p>
            <dl>
              <div>
                <dt>{t("Réponses réussies")}</dt>
                <dd>
                  {result().attempts - result().failures} / {result().attempts}
                </dd>
              </div>
              <div>
                <dt>{t("Requêtes échouées après reprises")}</dt>
                <dd>{result().failures}</dd>
              </div>
              <Show when={result().medianMs !== undefined}>
                <div>
                  <dt>{t("Temps de réponse médian")}</dt>
                  <dd>{ms(result().medianMs!)}</dd>
                </div>
                <div>
                  <dt>{t("Minimum / maximum")}</dt>
                  <dd>
                    {ms(result().minimumMs!)} / {ms(result().maximumMs!)}
                  </dd>
                </div>
              </Show>
              <Show when={result().variationMs !== undefined}>
                <div>
                  <dt>{t("Variation moyenne entre réponses consécutives")}</dt>
                  <dd>{ms(result().variationMs!)}</dd>
                </div>
              </Show>
              <div>
                <dt>{t("Durée du test")}</dt>
                <dd>{ms(result().elapsedMs)}</dd>
              </div>
              <div>
                <dt>{t("Mesuré le")}</dt>
                <dd>{new Date(result().checkedAt).toLocaleString(locale())}</dd>
              </div>
            </dl>
            <Show when={result().attempts < CONNECTION_PROBE_SAMPLES}>
              <p>{t("Test écourté : le délai d’envoi de nouvelles requêtes est dépassé.")}</p>
            </Show>
          </>
        )}
      </Show>
      <p class="muted">
        {t(
          "Ces temps incluent Phémios, le réseau, les reprises et le travail d’Aède. Ce test ne mesure ni le débit maximal ni les pertes de paquets et ne garantit pas l’absence de coupures audio.",
        )}
      </p>
    </div>
  );
}
