import { OpticalMaintenance } from "./OpticalMaintenance";
import { Show } from "solid-js";
import type { CdDrive } from "../cd/model";
import type { DvdSourceKind, OpticalMode, VideoMode } from "../dvd/model";
import { OpticalHeader } from "./OpticalHeader";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
import "./DvdContent.css";
/** Canonical optical-source actions, with one explicit busy source and no browser file paths. */
export function DvdHeader(props: {
  mode: VideoMode;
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
  opening?: DvdSourceKind | undefined;
  onOpen: (kind: DvdSourceKind) => unknown;
  onMode: (mode: OpticalMode) => unknown;
}) {
  return (
    <OpticalHeader mode={props.mode} disabled={props.busy} onChange={props.onMode}>
      <Show
        when={props.mode === "dvd"}
        fallback={
          <ActionButton
            icon="folder"
            busy={props.opening === "bluray"}
            disabled={!props.native || props.busy}
            onClick={() => void props.onOpen("bluray")}
          >
            {t("Ouvrir un dossier Blu-ray")}
          </ActionButton>
        }
      >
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
      </Show>
      <OpticalMaintenance
        native={props.native}
        available={!!props.selected || !!props.drive}
        busy={props.busy}
        reading={!!props.reading}
        playing={!!props.playing}
        ejecting={!!props.ejecting}
        refreshing={!!props.refreshing}
        image={!!props.image}
        ejectLabel={
          props.mode === "bluray"
            ? t("Fermer le Blu-ray")
            : props.image
              ? t("Fermer la source DVD")
              : t("Éjecter le DVD")
        }
        onEject={props.onEject}
        onRefresh={props.onRefresh}
        onCancel={props.onCancelRefresh}
      />
    </OpticalHeader>
  );
}
