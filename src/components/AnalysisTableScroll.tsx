import type { ParentProps } from "solid-js";
import { t } from "../i18n";

/** Make the overflow region reachable before its sortable columns and row controls. */
export function AnalysisTableScroll(props: ParentProps) {
  return (
    <div
      class="analysis-table-wrap"
      role="region"
      aria-label={t("Tableau des analyses")}
      tabindex={0}
    >
      {props.children}
    </div>
  );
}
