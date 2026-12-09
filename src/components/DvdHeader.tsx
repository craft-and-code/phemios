import { OpticalMaintenance } from "./OpticalMaintenance";
import type { CdDrive } from "../cd/model";
import { OpticalHeader } from "./OpticalHeader";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
import "./DvdContent.css";
/** Canonical optical-source actions, with one explicit busy source and no browser file paths. */
export function DvdHeader(props: {
  native: boolean;
  busy: boolean;
  selected?: boolean;
  discAvailable?: boolean | undefined;
  image?: boolean;
  drive?: CdDrive | undefined;
  reading?: boolean;
  playing?: boolean;
  ejecting?: boolean;
  refreshing?: boolean;
  onEject: () => unknown;
  onRefresh: () => unknown;
  onCancelRefresh: () => unknown;
  opening?: "disc" | "iso" | "folder" | undefined;
  onOpen: (kind: "disc" | "iso" | "folder") => unknown;
  onCd: () => unknown;
}) {
  return (
    <OpticalHeader dvd disabled={props.busy} onChange={() => props.onCd()}>
      <ActionButton
        icon="disc"
        busy={props.opening === "disc"}
        disabled={!props.native || props.busy || props.discAvailable === false}
        onClick={() => void props.onOpen("disc")}
      >
        {t("Lire un DVD")}
      </ActionButton>
      <ActionButton
        icon="document"
        busy={props.opening === "iso"}
        disabled={!props.native || props.busy}
        onClick={() => void props.onOpen("iso")}
      >
        {t("Ouvrir une ISO")}
      </ActionButton>
      <ActionButton
        icon="folder"
        busy={props.opening === "folder"}
        disabled={!props.native || props.busy}
        onClick={() => void props.onOpen("folder")}
      >
        {t("Ouvrir VIDEO_TS")}
      </ActionButton>
      <OpticalMaintenance
        native={props.native}
        available={!!props.selected || !!props.drive}
        busy={props.busy}
        reading={!!props.reading}
        playing={!!props.playing}
        ejecting={!!props.ejecting}
        refreshing={!!props.refreshing}
        image={!!props.image}
        ejectLabel={props.image ? t("Fermer la source DVD") : t("Éjecter le DVD")}
        onEject={props.onEject}
        onRefresh={props.onRefresh}
        onCancel={props.onCancelRefresh}
      />
    </OpticalHeader>
  );
}
