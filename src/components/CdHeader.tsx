import { IconButton } from "../../packages/ui/IconButton";
import { Show } from "solid-js";
import type { CdDrive } from "../cd/model";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import { RefreshButton } from "./RefreshButton";
import { OpticalHeader } from "./OpticalHeader";

/** Optical actions remain visible without a drive; active native reading blocks probing/ejection. */
export function CdHeader(props: {
  onDvd?: () => void;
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
      dvd={false}
      disabled={props.opening || props.ejecting || props.transportBusy}
      onChange={props.onDvd ? () => props.onDvd?.() : undefined}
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
      <div class="cd-header-maintenance">
        <IconButton
          class="icon-button"
          label={ejectLabel()}
          aria-busy={props.ejecting}
          disabled={
            !props.native ||
            !props.drive ||
            props.pending ||
            props.opening ||
            props.discPlaying ||
            props.ejecting ||
            props.transportBusy
          }
          onClick={props.onEject}
          icon={
            <Show when={!props.ejecting} fallback={<span class="spinner" />}>
              <Icon name={props.drive?.image ? "close" : "eject"} />
            </Show>
          }
        />
        <RefreshButton
          label={
            props.reading
              ? t("Arrêtez la lecture du CD pour actualiser les lecteurs.")
              : t("Actualiser")
          }
          busy={props.loading}
          disabled={
            !props.native ||
            props.ejecting ||
            props.opening ||
            props.reading ||
            props.transportBusy ||
            (props.pending && !props.loading)
          }
          onCancel={props.onCancel}
          onRefresh={props.onRefresh}
        />
      </div>
    </OpticalHeader>
  );
}
