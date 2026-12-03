import { Show } from "solid-js";
import { chainLabel, type AudioObservation, type ChainFormat } from "../library/audio-chain";
import { t, locale } from "../i18n";
import "./DspDiagnosticView.css";
export function chainFormat(f: ChainFormat | null): string {
  return f
    ? `${(f.rate / 1000).toLocaleString(locale())} kHz · ${f.bits ? `${f.bits} ${t("bits utiles")}` : t("précision inconnue")} · ${f.channels ? `${f.channels} ${t("canaux")}` : t("canaux inconnus")}`
    : t("Non observé");
}
/** Read-only evidence, separate from the mode selector that can describe pending intent. */
export function AudioChainStatusView(props: { observation: AudioObservation; compact?: boolean }) {
  return (
    <div
      class="audio-chain-status"
      classList={{ "audio-chain-compact": props.compact }}
      data-observed={props.observation.chain?.live === true}
    >
      <strong>{t(chainLabel(props.observation))}</strong>
      <Show when={props.observation.chain}>
        {(c) => (
          <small>
            {chainFormat(c().input)} → {chainFormat(c().output)}
            {c().destination === "tv" ? ` · ${t("vers le partage TV")}` : ""}
          </small>
        )}
      </Show>
      <Show when={!props.observation.chain}>
        <small>{t(props.observation.reason)}</small>
      </Show>
      <Show when={props.observation.chain?.route === "network"}>
        <small>{t("Flux confirmé par le récepteur · sortie physique non mesurée")}</small>
      </Show>
      <Show when={props.observation.chain?.live === false}>
        <small>{t("Lecture en pause · format et traitements du dernier flux utilisé.")}</small>
      </Show>
      <Show when={props.observation.state === "paused" && props.observation.chain?.live}>
        <small>{t("Flux ouvert en pause · dernières mesures produites")}</small>
      </Show>
      <Show when={props.compact}>
        <a href="#/doctor/dsp">{t("DSP et chaîne audio")}</a>
      </Show>
    </div>
  );
}
