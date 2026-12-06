import { Feedback } from "./Feedback";
import { createUniqueId, Show } from "solid-js";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { t } from "../i18n";
import type { PlaybackMeterMode } from "../library/playback-meter-preference";

/** Choose the reading shown beneath the cover without issuing a playback command. */
export function PlaybackMeterSettings(props: {
  mode: PlaybackMeterMode;
  error: string;
  onChange: (value: string) => void;
}) {
  const id = createUniqueId();
  const options: readonly { value: PlaybackMeterMode; label: string }[] = [
    { value: "rms-peak", label: "RMS et crêtes (dBFS)" },
    { value: "ppm-iia", label: "PPM IIa (BBC)" },
    { value: "ppm-iib", label: "PPM IIb (EBU)" },
  ];
  return (
    <section class="settings-card">
      <h2>{t("Mesure des niveaux")}</h2>
      <label>
        {t("Indicateur sous la pochette")}
        <ChoiceSelect
          label={t("Indicateur sous la pochette")}
          value={props.mode}
          options={options.map((option) => ({ ...option, label: t(option.label) }))}
          onChange={props.onChange}
        />
      </label>
      <p id={`${id}-help`}>
        {t(
          "Les modes PPM utilisent le PCM de la sortie native et un repère d’alignement à −18 dBFS.",
        )}
      </p>
      <Show when={props.error}>
        <Feedback error message={props.error} />
      </Show>
    </section>
  );
}
