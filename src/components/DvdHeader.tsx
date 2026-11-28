import { StickyHeader } from "./StickyHeader";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
import "./DvdContent.css";
/** Canonical optical-source actions, with one explicit busy source and no browser file paths. */
export function DvdHeader(props: {
  native: boolean;
  busy: boolean;
  opening?: "disc" | "iso" | "folder" | undefined;
  onOpen: (kind: "disc" | "iso" | "folder") => unknown;
  onCd: () => unknown;
}) {
  return (
    <StickyHeader>
      <div class="page-heading cd-header-heading">
        <h1 class="dvd-heading">{t("Lecteur DVD")}</h1>
        <div class="dvd-source-actions">
          <ActionButton
            icon="disc"
            busy={props.opening === "disc"}
            disabled={!props.native || props.busy}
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
          <ActionButton icon="cd" disabled={props.busy} onClick={() => void props.onCd()}>
            {t("CD audio")}
          </ActionButton>
        </div>
      </div>
    </StickyHeader>
  );
}
