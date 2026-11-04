import { Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
/** Offline and Web presentations can always choose plain PCM; unsupported transports stay explicit. */
export function PlaybackModeSelect(props: {
  policy: string;
  busy: boolean;
  web: boolean;
  cd: boolean;
  hq: boolean;
  hqAvailable?: boolean;
  onSetupHq?: () => void;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <label>
        {t("Mode de lecture")}{" "}
        <ChoiceSelect
          label={t("Mode de lecture")}
          disabled={props.busy || props.cd}
          value={props.cd ? "without-effects" : props.hq ? "hqplayer" : props.policy}
          onChange={props.onChange}
          options={[
            {
              value: "hqplayer",
              label:
                props.hqAvailable || props.hq
                  ? t("Traitement HQPlayer")
                  : t("HQPlayer · non connecté"),
              disabled: props.web || (!props.hqAvailable && !props.hq),
            },
            { value: "without-effects", label: t("Sans DSP") },
            { value: "dop", label: t("DSD via DoP · DAC compatible requis"), disabled: props.web },
            { value: "dsp", label: t("DSP"), disabled: props.web },
            {
              value: "bit-perfect",
              label: t("PCM entier · DAC USB exclusif"),
              disabled: props.web,
            },
          ]}
        />
      </label>
      <Show when={!props.web && !props.hq && !props.hqAvailable && props.onSetupHq}>
        <button
          type="button"
          class="metadata-link"
          disabled={props.busy || props.cd}
          onClick={() => props.onSetupHq?.()}
        >
          {t("Configurer HQPlayer")}
        </button>
      </Show>
      <Show when={props.web}>
        <small>{t("Le DSP et HQPlayer nécessitent l’application native.")}</small>
      </Show>
    </>
  );
}
