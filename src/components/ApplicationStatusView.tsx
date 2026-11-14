import { createUniqueId, For, Show, type JSX } from "solid-js";
import { Feedback } from "./Feedback";
import { locale, t } from "../i18n";
import type { PlaybackConnection } from "../library/playback-diagnostic-connection";
import type { RuntimeInfo } from "../platform/desktop";

const features = [
  { capability: "missing_label_logos_v1", label: "Labels sans logo" },
  { capability: "missing_artist_artwork_v2", label: "Visuels d’artistes" },
  {
    capability: "personal_reattachment_forget_all_v1",
    label: "Suppression groupée des données à réassocier",
  },
  { capability: "fingerprint_job", label: "Calcul des empreintes Chromaprint" },
];

/** Display confirmed information for the selected login beside the device-wide journal. */
export function ApplicationStatusView(props: {
  runtime: RuntimeInfo | undefined;
  runtimeError: string;
  source: string | undefined;
  role: string | undefined;
  connection: PlaybackConnection | undefined;
  checking: boolean;
  connectionError: string;
  lastSync: number | undefined;
  refresh?: JSX.Element;
}) {
  const heading = createUniqueId();
  const unavailable = () => {
    const supported = props.connection?.capabilities;
    return supported
      ? features.filter(({ capability }) => {
          if (capability === "fingerprint_job" && props.role !== "admin") return false;
          if (capability === "personal_reattachment_forget_all_v1" && props.role === "auditor")
            return false;
          return !supported.includes(capability);
        })
      : [];
  };
  const engineStatus = () =>
    props.connection
      ? (props.connection.versions?.aede ?? t("Version inconnue"))
      : props.checking
        ? t("Vérification de la connexion…")
        : props.connectionError
          ? t("Connexion indisponible")
          : t("Vérification interrompue");
  return (
    <section class="settings-card application-status" aria-labelledby={heading}>
      <div class="section-heading">
        <h2 id={heading}>{t("Versions et synchronisation")}</h2>
        <Show when={props.source}>{props.refresh}</Show>
      </div>
      <dl class="product-versions">
        <div class="product-version">
          <dt>{t("Version de Phémios")}</dt>
          <dd>
            <Show when={props.runtime} fallback={t("Version inconnue")}>
              {(runtime) => (
                <>
                  {runtime().version} ·{" "}
                  {runtime().native ? t("Application native") : t("Interface web")}
                </>
              )}
            </Show>
          </dd>
        </div>
        <div class="product-version">
          <dt>{t("Moteur Aède sélectionné")}</dt>
          <dd>
            <Show when={props.source} fallback={t("Aucune connexion à Aède")}>
              {(source) => (
                <>
                  {source()} · {engineStatus()}
                </>
              )}
            </Show>
          </dd>
        </div>
        <Show when={props.source}>
          <div class="product-version">
            <dt>{t("Dernière synchronisation")}</dt>
            <dd>
              <Show when={props.lastSync} fallback={t("Aucune dans cette session")}>
                {(at) => (
                  <time dateTime={new Date(at()).toISOString()}>
                    {new Date(at()).toLocaleString(locale(), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                )}
              </Show>
            </dd>
          </div>
        </Show>
      </dl>
      <Show when={unavailable().length}>
        <h3>{t("Fonctions non prises en charge par ce moteur")}</h3>
        <ul>
          <For each={unavailable()}>{({ label }) => <li>{t(label)}</li>}</For>
        </ul>
      </Show>
      <Feedback error persistent message={props.runtimeError || props.connectionError} />
    </section>
  );
}
