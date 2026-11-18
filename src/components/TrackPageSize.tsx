import { t } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";

/** Shared bounded track-count selector for catalogue pages and listening history. */
export function TrackPageSize(props: {
  value: number;
  sizes: readonly number[];
  onChange: (size: number) => void;
}) {
  return (
    <div class="track-page-size">
      <span>{t("Pistes par page")}</span>
      <ChoiceSelect
        label={t("Pistes par page")}
        value={props.value}
        onChange={(value) => props.onChange(Number(value))}
        options={props.sizes.map((size) => ({
          value: String(size),
          label: String(size),
        }))}
      />
    </div>
  );
}
