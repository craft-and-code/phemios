import { t } from "../i18n";
import { Icon } from "./Icon";
/** The pressed slashed circle means omission, never deletion or unavailable direct play. */
export function AlbumTrackVisibilityButton(props: {
  hidden: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const label = () =>
    props.hidden
      ? t("Réintégrer cette piste à la lecture de l’album")
      : t("Masquer cette piste pour la lecture de l’album");
  return (
    <button
      class="icon-button quiet album-track-visibility"
      aria-pressed={props.hidden}
      title={label()}
      aria-label={label()}
      disabled={props.disabled}
      onClick={props.onToggle}
    >
      <Icon name="album-hide" />
    </button>
  );
}
