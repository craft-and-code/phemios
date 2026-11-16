import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import "./PlaybackDsp.css";
/** One scrollable workspace; native/profile ownership stays in its host. */
export function PlaybackDspView(props: {
  unavailable: string;
  canActivate: boolean;
  onActivate: () => void;
  basics: JSX.Element;
  presets: JSX.Element;
  editor: JSX.Element;
  impulse: JSX.Element;
  document: JSX.Element;
  feedback?: JSX.Element;
  album?: JSX.Element;
}) {
  return (
    <article class="playback-dsp-workspace">
      <div class="dsp-workspace-content">
        <header class="dsp-workspace-heading">
          <h1>{t("Réglages DSP")}</h1>
        </header>
        <Show when={props.unavailable}>
          <div class="dsp-workspace-notice">
            <p>{props.unavailable}</p>
            <Show when={props.canActivate}>
              <button type="button" onClick={props.onActivate}>
                {t("Activer le mode DSP")}
              </button>
            </Show>
          </div>
        </Show>
        <section class="dsp-workspace-card">
          <h2>{t("Réglages rapides")}</h2>
          {props.basics}
        </section>
        <section class="dsp-workspace-card">
          <h2>{t("Égalisation et traitements avancés")}</h2>
          {props.editor}
        </section>
        <div class="dsp-workspace-profiles">
          <section class="dsp-workspace-card">
            <h2>{t("Préréglages et profils")}</h2>
            {props.presets}
            {props.impulse}
            {props.document}
          </section>
          <Show when={props.album}>
            <section class="dsp-workspace-card">
              <h2>{t("Correction de l’album")}</h2>
              {props.album}
            </section>
          </Show>
        </div>
        <Show when={props.feedback}>
          <details class="dsp-workspace-card dsp-workspace-feedback">
            <summary>{t("Contrôles et mesures DSP")}</summary>
            <p class="muted">
              {t(
                "Ces informations décrivent le traitement observé pendant la lecture, pas seulement les réglages enregistrés.",
              )}
            </p>
            {props.feedback}
          </details>
        </Show>
      </div>
    </article>
  );
}
