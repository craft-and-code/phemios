import { For, type JSX } from "solid-js";
import {
  creditAuditLabels,
  creditAuditStatuses,
  type CreditStatus,
} from "../library/credit-audit-model";
import { t } from "../i18n";
/** Compact audit controls keep Refresh beside the six status filters whenever the viewport allows. */
export function CreditAuditFilters(props: {
  status: CreditStatus | "";
  onStatus: (status: CreditStatus | "") => void;
  refresh: JSX.Element;
}) {
  return (
    <div class="doctor-report-toolbar credit-audit-toolbar">
      <div class="choices" aria-label={t("Filtrer la couverture des crédits")}>
        <For each={["", ...creditAuditStatuses] as const}>
          {(key) => (
            <button
              type="button"
              aria-pressed={props.status === key}
              onClick={() => props.onStatus(key)}
            >
              {t(key ? creditAuditLabels[key] : "Tous")}
            </button>
          )}
        </For>
      </div>
      {props.refresh}
    </div>
  );
}
