import { Show } from "solid-js";
import { StatusBadge } from "../../packages/ui/StatusBadge";
import { Icon } from "./Icon";
import { t } from "../i18n";
import "./PlaybackDsp.css";
/** Compact saved intent keeps the format row height and distinguishes global from album settings. */
export function DspIndicator(props: {
  reference: string;
  saved: boolean;
  global: boolean;
  bypassed: boolean;
}) {
  const label = () =>
    props.saved
      ? t("Correction EQ et gain enregistrée pour cet album")
      : props.bypassed
        ? t("Réglages DSP globaux enregistrés, non utilisés avec cette sortie")
        : t("Réglages DSP globaux enregistrés ; ils ne sont pas spécifiques à cet album");
  return (
    <Show when={props.saved || props.global}>
      <a
        class="album-dsp-indicator"
        href={`#/playback?dsp=${encodeURIComponent(props.reference)}`}
        aria-label={label()}
        title={label()}
      >
        <StatusBadge tone={props.saved ? "clean" : "quality"}>
          <Icon name="dsp" />
        </StatusBadge>
      </a>
    </Show>
  );
}
