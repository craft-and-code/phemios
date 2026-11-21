import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
import type { DspSettings } from "../library/audio-preferences";
/** The footer and Preferences edit the same normalization setting, independently of transport. */
export function PlaybackNormalizationSelect(props: {
  value: DspSettings["normalize"];
  disabled: boolean;
  onChange: (value: DspSettings["normalize"]) => void;
}) {
  return (
    <label>
      {t("Normalisation")}{" "}
      <ChoiceSelect
        label={t("Normalisation")}
        value={props.value}
        disabled={props.disabled}
        onChange={(value) => {
          if (value === "off" || value === "track" || value === "album") props.onChange(value);
        }}
        options={[
          { value: "off", label: t("Désactivée") },
          { value: "track", label: t("Par piste") },
          { value: "album", label: t("Par album") },
        ]}
      />
    </label>
  );
}
