import { Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
/** Native playback modes retain explicit device and optical-source admission. */
export function PlaybackModeSelect(props: {
  policy: string;
  busy: boolean;
  cd: boolean;
  hq: boolean;
  hqAvailable?: boolean;
  onSetupHq?: () => void;
  onChange: (value: string) => void;
}) {
  const hqAvailable = () => props.hqAvailable ?? props.hq;
  return (
    <>
      <label>
        {t("Mode de lecture")}{" "}
        <ChoiceSelect
          label={t("Mode de lecture")}
          disabled={props.busy}
          value={props.hq ? "hqplayer" : props.policy}
          onChange={props.onChange}
          options={[
            {
              value: "hqplayer",
              label: hqAvailable() ? t("Traitement HQPlayer") : t("HQPlayer · non connecté"),
              disabled: props.cd || !hqAvailable(),
            },
            { value: "without-effects", label: t("Sans DSP") },
            {
              value: "dop",
              label: t("DSD via DoP · DAC compatible requis"),
              disabled: props.cd,
            },
            { value: "dsp", label: t("DSP") },
            {
              value: "bit-perfect",
              label: t("PCM entier · DAC USB exclusif"),
              disabled: props.cd,
            },
          ]}
        />
      </label>
      <Show when={!hqAvailable() && props.onSetupHq}>
        <button
          type="button"
          class="metadata-link"
          disabled={props.busy || props.cd}
          onClick={() => props.onSetupHq?.()}
        >
          {t("Configurer HQPlayer")}
        </button>
      </Show>
    </>
  );
}
