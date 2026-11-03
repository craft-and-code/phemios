import { t } from "../../i18n";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
/** Selection-level actions share the same admission as the per-entry controls. */
export function FolderActions(props: {
  play: boolean;
  append: boolean;
  view: boolean;
  reveal: boolean;
  favorite: boolean;
  favorited?: boolean;
  copy: boolean;
  onPlay: () => void;
  onAppend: () => void;
  onView: () => void;
  onReveal: () => void;
  onFavorite: () => void;
  onCopy: () => void;
}) {
  return (
    <div class="folder-browser-actions">
      <Button
        disabled={!props.play}
        title="Lire"
        icon={<Icon name="play" />}
        onClick={props.onPlay}
      >
        Lire
      </Button>
      <Button
        disabled={!props.view}
        onClick={props.onView}
        icon={<Icon name="maximize" />}
        title={t("Afficher le fichier dans toute la vue Dossiers")}
      >
        {t("Agrandir le fichier")}
      </Button>
      <Button
        disabled={!props.append}
        onClick={props.onAppend}
        icon={<Icon name="plus" />}
        title="Ajouter à la file"
      >
        Ajouter à la file
      </Button>
      <Button
        disabled={!props.reveal}
        icon={<Icon name="external" />}
        onClick={props.onReveal}
        title="Montrer l’élément dans le Finder ou l’explorateur de fichiers du système"
      >
        Afficher dans l’explorateur
      </Button>
      <Button
        disabled={!props.favorite}
        aria-pressed={props.favorited ?? false}
        class="folder-favorite-action"
        onClick={props.onFavorite}
        icon={<Icon name="star" />}
        title="Épingler ce dossier dans les favoris de cet explorateur uniquement"
      >
        Favori
      </Button>
      <Button
        disabled={!props.copy}
        onClick={props.onCopy}
        icon={<Icon name="copy" />}
        title="Copier le chemin"
      >
        Copier le chemin
      </Button>
    </div>
  );
}
