import { Show, type JSX } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
import "./PlaybackDsp.css";
/** One scrollable workspace; native/profile ownership stays in its host. */
export function PlaybackDspView(props: {
  enabled: boolean;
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
      <header class="dsp-workspace-heading">
        <div>
          <h1>
            <Icon name="dsp" />
            {t("Réglages DSP")}
          </h1>
          <p>{t("Façonnez le son depuis un seul endroit. Vos fichiers audio restent intacts.")}</p>
        </div>
        <span class="badge">
          {props.enabled ? t("Mode DSP sélectionné") : t("Traitements désactivés")}
        </span>
      </header>
      <div class="dsp-workspace-content">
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
        <div class="dsp-workspace-overview">
          <section class="dsp-workspace-card">
            <h2>{t("Réglages rapides")}</h2>
            {props.basics}
          </section>
          <section class="dsp-workspace-card">
            <h2>{t("Préréglages et profils")}</h2>
            <p class="muted">
              {t(
                "Retrouvez la bibliothèque commune, enregistrez vos réglages ou importez un profil.",
              )}
            </p>
            {props.presets}
            <p class="muted">
              {t(
                "La normalisation, le crossfeed, la protection et la convolution prennent effet à la prochaine ouverture de lecture.",
              )}
            </p>
            {props.impulse}
            {props.document}
          </section>
        </div>
        <section class="dsp-workspace-card">
          <h2>{t("Égalisation et traitements avancés")}</h2>
          <p class="muted">
            {t(
              "Réglez la courbe et ses bandes, recherchez un profil AutoEq, ajustez le casque ou préparez une correction acoustique. Les changements restent un brouillon jusqu’au clic sur Appliquer à la lecture.",
            )}
          </p>
          {props.editor}
        </section>
        <Show when={props.album}>
          <section class="dsp-workspace-card">
            <h2>{t("Correction de l’album")}</h2>
            {props.album}
          </section>
        </Show>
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
