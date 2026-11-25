import { Show } from "solid-js";
import { Icon } from "./Icon";
import { ActivityGlyph } from "./ActivityGlyph";
import { t } from "../i18n";
/** Clearing remains disabled until the existing stop-and-forget operation acknowledges completion. */
export function QueueClearButton(props: {
  count: number;
  busy: boolean;
  clearing: boolean;
  onClear: () => void;
  standalone?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      class={props.standalone ? undefined : "icon-button quiet"}
      aria-label={t("Vider la liste de lecture")}
      title={t("Vider la liste et arrêter la lecture")}
      aria-busy={props.clearing || undefined}
      disabled={!props.count || props.busy || props.clearing}
      onClick={props.onClear}
    >
      <Show
        when={props.standalone}
        fallback={
          <Show when={props.clearing} fallback={<Icon name="trash" />}>
            <ActivityGlyph />
          </Show>
        }
      >
        {t("Vider la liste de lecture")}
      </Show>
    </button>
  );
}
