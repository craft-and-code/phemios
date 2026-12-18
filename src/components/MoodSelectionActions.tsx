import { Show } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Edit the current mood or play its confirmed track selection. */
export function MoodSelectionActions(props: {
  colorOnly: boolean;
  canEdit: boolean;
  hasTracks: boolean;
  playDisabled: boolean;
  onEdit: () => void;
  onPlay: () => void;
}) {
  return (
    <div class="choices">
      <IconButton
        class="icon-button"
        disabled={!props.canEdit}
        label={props.colorOnly ? t("Modifier la couleur de l’ambiance") : t("Modifier l’ambiance")}
        icon={<Icon name={props.colorOnly ? "palette" : "edit"} />}
        onClick={props.onEdit}
      />
      <Show when={props.hasTracks}>
        <button
          type="button"
          class="primary mood-play-all"
          disabled={props.playDisabled}
          onClick={props.onPlay}
        >
          <Icon name="play" /> {t("Lire cette ambiance")}
        </button>
      </Show>
    </div>
  );
}
