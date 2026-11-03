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
    <label>
      {t("Mode de lecture")}{" "}
      <ChoiceSelect
        label={t("Mode de lecture")}
        disabled={props.busy || props.cd}
        value={props.cd ? "without-effects" : props.hq ? "hqplayer" : props.policy}
        onChange={(value) => {
          if (value === "hqplayer" && !props.hqAvailable && !props.hq) props.onSetupHq?.();
          else props.onChange(value);
        }}
        options={[
          {
            value: "hqplayer",
            label:
              props.hqAvailable || props.hq
                ? t("Traitement HQPlayer")
                : t("HQPlayer · configurer la connexion"),
            disabled: props.web || (!props.hqAvailable && !props.hq && !props.onSetupHq),
          },
          { value: "without-effects", label: t("Sans DSP") },
          { value: "dop", label: t("DSD via DoP · DAC compatible requis"), disabled: props.web },
          { value: "dsp", label: t("DSP · normalisation album"), disabled: props.web },
          {
            value: "bit-perfect",
            label: t("PCM entier · sortie native dédiée"),
            disabled: props.web,
          },
        ]}
      />
      <Show when={props.web}>
        <small>{t("Le DSP et HQPlayer nécessitent l’application native.")}</small>
      </Show>
    </label>
  );
}
