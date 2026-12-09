import { Show } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { RefreshButton } from "./RefreshButton";

/** CD and DVD share optical maintenance admission and the same cancellable controls. */
export function OpticalMaintenance(props: {
  native: boolean;
  available: boolean;
  busy: boolean;
  reading: boolean;
  playing: boolean;
  ejecting: boolean;
  refreshing: boolean;
  image?: boolean;
  ejectLabel: string;
  refreshLabel?: string;
  onEject: () => unknown;
  onRefresh: () => unknown;
  onCancel: () => unknown;
}) {
  return (
    <div class="cd-header-maintenance">
      <IconButton
        class="icon-button quiet"
        label={props.ejectLabel}
        aria-busy={props.ejecting}
        disabled={
          !props.native ||
          !props.available ||
          props.busy ||
          props.playing ||
          props.ejecting ||
          props.refreshing
        }
        onClick={() => void props.onEject()}
        icon={
          <Show when={!props.ejecting} fallback={<span class="spinner" />}>
            <Icon name={props.image ? "close" : "eject"} />
          </Show>
        }
      />
      <RefreshButton
        label={props.refreshLabel ?? t("Actualiser")}
        busy={props.refreshing}
        disabled={
          !props.native || props.reading || props.ejecting || (props.busy && !props.refreshing)
        }
        onCancel={props.onCancel}
        onRefresh={props.onRefresh}
      />
    </div>
  );
}
