import { Show } from "solid-js";
import { t } from "../i18n";
/** An activity indicator centred inside its positioned view leaves status text to accessibility rather than page chrome. */
export function PageLoader(props: { label?: string; inline?: boolean; result?: boolean }) {
  return (
    <div
      class="page-loader"
      classList={{
        "page-loader-inline": props.inline,
        "empty-state": props.result,
        "page-loader-result": props.result,
      }}
      role="status"
      aria-label={props.label ?? t("Chargement…")}
    >
      <span class="spinner" aria-hidden="true" />
      <Show when={props.result}>
        <p aria-hidden="true">&nbsp;</p>
      </Show>
    </div>
  );
}
