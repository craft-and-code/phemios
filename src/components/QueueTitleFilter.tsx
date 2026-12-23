import { createEffect, createSignal, type Accessor } from "solid-js";
import { t } from "../i18n";
import { ClearableSearchInput } from "./SearchField";

/** Clear the local draft when the full queue becomes too short to filter. */
export function createQueueTitleFilter(count: Accessor<number>) {
  const [draft, setDraft] = createSignal("");
  const disabled = () => count() < 3;
  createEffect(() => {
    if (disabled()) setDraft("");
  });
  return {
    disabled,
    value: () => (disabled() ? "" : draft()),
    setDraft,
  };
}

/** Filter the visible occurrences as the user types. */
export function QueueTitleFilter(props: { filter: ReturnType<typeof createQueueTitleFilter> }) {
  return (
    <search class="queue-title-filter" aria-label={t("Filtrer les titres")}>
      <ClearableSearchInput
        aria-label={t("Filtrer les titres")}
        placeholder={t("Filtrer les titres")}
        disabled={props.filter.disabled()}
        value={props.filter.value()}
        onInput={(event) => props.filter.setDraft(event.currentTarget.value)}
        onClear={() => props.filter.setDraft("")}
      />
    </search>
  );
}
