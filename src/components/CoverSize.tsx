import { t } from "../i18n";
import { Icon } from "./Icon";
import { ScrubRange } from "./ScrubRange";
/** Explicit pixel size; pointer double-click or keyboard activation restores the default. */
export function CoverSize(props: {
  value: number;
  resetValue?: number;
  label?: string | undefined;
  disabled: boolean;
  onChange: (value: number) => void;
  onPreview?: (value: number) => void;
}) {
  const label = () => props.label ?? t("Taille des pochettes");
  const resetLabel = () =>
    props.label
      ? t("Réinitialiser · {0}", props.label)
      : t("Taille des pochettes · double-clic pour réinitialiser");
  const reset = () => {
    if (!props.disabled) props.onChange(props.resetValue ?? 150);
  };
  return (
    <div
      role="group"
      aria-label={label()}
      class="cover-size-control"
      classList={{ "cover-size-disabled": props.disabled }}
      title={t("Taille des pochettes · double-clic pour réinitialiser")}
    >
      <button
        type="button"
        class="cover-size-reset"
        aria-label={resetLabel()}
        title={t("Taille des pochettes · double-clic pour réinitialiser")}
        disabled={props.disabled}
        onDblClick={reset}
        onClick={(event) => {
          if (event.detail === 0) reset();
        }}
      >
        <Icon name="cover-size" />
      </button>
      <ScrubRange
        class="cover-size-range"
        aria-label={label()}
        aria-valuetext={`${props.value} px`}
        title={t("Taille des pochettes · double-clic pour réinitialiser")}
        min={100}
        max={280}
        step={10}
        value={props.value}
        disabled={props.disabled}
        onInput={(event) => (props.onPreview ?? props.onChange)(event.currentTarget.valueAsNumber)}
        onChange={(event) => {
          if (props.onPreview) props.onChange(event.currentTarget.valueAsNumber);
        }}
        onDblClick={reset}
      />
      <output class="cover-size-value">{props.value} px</output>
    </div>
  );
}
