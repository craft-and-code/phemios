import { createUniqueId, For, Show } from "solid-js";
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
      <label for={id}>
        {t("Indicateur sous la pochette")}
        <select
          id={id}
          name="playback-meter"
          aria-describedby={`${id}-help`}
          onChange={(event) => {
            props.onChange(event.currentTarget.value);
            event.currentTarget.value = props.mode;
          }}
        >
          <For each={options}>
            {(option) => (
              <option value={option.value} selected={props.mode === option.value}>
                {t(option.label)}
              </option>
            )}
          </For>
        </select>
      </label>
      <p id={`${id}-help`}>
        {t(
          "Les modes PPM utilisent le PCM de la sortie native et un repère d’alignement à −18 dBFS.",
        )}
      </p>
      <Show when={props.error}>
        <p role="alert">{props.error}</p>
      </Show>
    </section>
  );
}
