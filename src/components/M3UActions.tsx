import { Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { ActivityGlyph } from "./ActivityGlyph";
import { DownloadButton } from "./DownloadButton";
/** Keep stable album actions while allowing explicit regeneration after inclusion changes. */
export function M3UActions(props: {
  available: boolean;
  canCreate: boolean;
  canUpdate?: boolean;
  enabled: boolean;
  busy: boolean;
  identity: unknown;
  onCreate: () => void;
  onDownload: () => Promise<boolean>;
}) {
  return (
    <div class="m3u-actions">
      <button
        type="button"
        class="icon-button quiet"
        aria-label={t(
          props.available && props.canUpdate
            ? "Mettre à jour le M3U sur Aède"
            : "Enregistrer le M3U sur Aède",
        )}
        title={t(
          props.available && props.canUpdate
            ? "Mettre à jour le M3U sur Aède"
            : "Enregistrer le M3U sur Aède",
        )}
        disabled={
          !props.enabled || props.busy || (props.available ? !props.canUpdate : !props.canCreate)
        }
        onClick={props.onCreate}
      >
        <Show when={props.busy && !props.available} fallback={<Icon name="playlist" />}>
          <ActivityGlyph />
        </Show>
      </button>
      <DownloadButton
        label={t("Télécharger le M3U")}
        identity={props.identity}
        disabled={!props.enabled || !props.available || props.busy}
        onClick={props.onDownload}
      />
    </div>
  );
}
