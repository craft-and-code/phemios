import { Show, type JSX } from "solid-js";
import { ResultCount } from "./ResultCount";
import "./SelectionFilterEnd.css";
/** Keep the trailing actions anchored while a result count loads, fails or changes width. */
export function SelectionFilterEnd(props: {
  count?: number | undefined;
  sizing?: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <>
      <div class="selection-filter-end">
        <span class="selection-result-count">
          <Show when={props.count !== undefined}>
            <ResultCount value={props.count ?? 0} />
          </Show>
        </span>
        <div class="selection-filter-actions">{props.children}</div>
      </div>
      <Show when={props.sizing}>
        {(sizing) => <div class="catalog-tools selection-filter-tools">{sizing()}</div>}
      </Show>
    </>
  );
}
