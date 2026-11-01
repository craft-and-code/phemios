import { t } from "../i18n";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
/** Checked means included. A failed save retains the last confirmed state. */
export function AlbumTrackCheckbox(props: {
  hidden: boolean;
  disabled?: boolean;
  title?: string | undefined;
  onToggle: () => void;
}) {
  const label = () =>
    props.title
      ? t("Inclure {0} dans la lecture de l’album", props.title)
      : t("Inclure cette piste dans la lecture de l’album");
  return (
    <CheckboxRow
      checked={!props.hidden}
      disabled={props.disabled}
      aria-label={label()}
      title={label()}
      labelProps={{ class: "album-track-include" }}
      onChange={(event) => {
        event.currentTarget.checked = !props.hidden;
        props.onToggle();
      }}
    >
      <span class="sr-only">{label()}</span>
    </CheckboxRow>
  );
}
