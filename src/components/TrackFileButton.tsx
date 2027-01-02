import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import { isMac } from "../library/selection";
import { Icon } from "./Icon";

/** Use the system file browser's name for the track action. */
export function TrackFileButton(props: { busy?: boolean; onReveal: () => void }) {
  return (
    <Button busy={props.busy} icon={<Icon name="search" />} onClick={props.onReveal}>
      {isMac() ? t("Afficher dans le Finder") : t("Afficher dans l’explorateur")}
    </Button>
  );
}
