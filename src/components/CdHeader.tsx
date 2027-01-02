import { OpticalMaintenance } from "./OpticalMaintenance";
import type { CdDrive } from "../cd/model";
import type { OpticalMode } from "../dvd/model";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { OpticalHeader } from "./OpticalHeader";

/** Optical actions remain visible without a drive; active native reading blocks probing/ejection. */
export function CdHeader(props: {
  onMode?: (mode: OpticalMode) => unknown;
  drive: CdDrive | undefined;
  native: boolean;
  opening: boolean;
  ejecting: boolean;
  pending: boolean;
  loading: boolean;
  reading: boolean;
  discPlaying: boolean;
  transportBusy: boolean;
  onOpen: () => void;
  onEject: () => void;
  onRefresh: () => unknown;
  onCancel: () => void;
}) {
  const ejectLabel = () => (props.drive?.image ? t("Fermer l’image CD") : t("Éjecter le CD"));
  return (
    <OpticalHeader
      mode="cd"
      disabled={props.opening || props.ejecting || props.transportBusy}
      onChange={props.onMode}
    >
      <ActionButton
        icon="folder"
        busy={props.opening}
        disabled={
          !props.native || props.pending || props.ejecting || props.reading || props.transportBusy
        }
        onClick={props.onOpen}
      >
        {t("Ouvrir une image CUE")}
      </ActionButton>
      <OpticalMaintenance
        native={props.native}
        available={!!props.drive}
        image={!!props.drive?.image}
        busy={props.pending || props.opening || props.ejecting || props.transportBusy}
        reading={props.reading}
        playing={props.discPlaying}
        ejecting={props.ejecting}
        refreshing={props.loading}
        ejectLabel={ejectLabel()}
        refreshLabel={
          props.reading
            ? t("Arrêtez la lecture du CD pour actualiser les lecteurs.")
            : t("Actualiser")
        }
        onEject={props.onEject}
        onRefresh={props.onRefresh}
        onCancel={props.onCancel}
      />
    </OpticalHeader>
  );
}
