import { entityKindLabel } from "./entity-kind-label";
import type { PersonalItemKind } from "../library/personal-items";
import { Show } from "solid-js";
import { t } from "../i18n";
export type RatingKind = PersonalItemKind;
/** Type and stars remain separated; unknown ratings never become zero stars. */
export function RatingSummary(props: { kind: RatingKind; value?: number | null | undefined }) {
  const kind = () => entityKindLabel(props.kind);
  const valid = () =>
    Number.isInteger(props.value) && (props.value ?? 0) >= 1 && (props.value ?? 0) <= 5;
  return (
    <small class="card-rating rating-summary">
      <span class="rating-summary-kind">{kind()}</span>{" "}
      <Show when={valid()} fallback={<span>{t("Note indisponible")}</span>}>
        <span role="img" aria-label={t("Note : {0} sur 5", props.value ?? 0)}>
          {"★".repeat(valid() ? (props.value ?? 0) : 0)}
        </span>
      </Show>
    </small>
  );
}
