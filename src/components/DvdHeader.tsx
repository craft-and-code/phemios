import { IconButton } from "../../packages/ui/IconButton";
import { Show } from "solid-js";
import { Icon } from "./Icon";
import { RefreshButton } from "./RefreshButton";
import { OpticalHeader } from "./OpticalHeader";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
import "./DvdContent.css";
/** Canonical optical-source actions, with one explicit busy source and no browser file paths. */
export function DvdHeader(props: {
  native: boolean;
  busy: boolean;
  selected?: boolean;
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
      <div class="cd-header-maintenance">
        <IconButton
          class="icon-button"
          label={t("Éjecter le DVD")}
          aria-busy={props.ejecting}
          disabled={!props.native || !props.selected || props.busy || props.playing}
          onClick={() => void props.onEject()}
          icon={
            <Show when={!props.ejecting} fallback={<span class="spinner" />}>
              <Icon name="eject" />
            </Show>
          }
        />
        <RefreshButton
          busy={!!props.refreshing}
          disabled={!props.native || !!props.reading || (props.busy && !props.refreshing)}
          onCancel={props.onCancelRefresh}
          onRefresh={props.onRefresh}
        />
      </div>
    </OpticalHeader>
  );
}
