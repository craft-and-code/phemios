import { For, Show, type JSX } from "solid-js";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Shared selector layout, independent of providers and private rule reads. */
export function AdvancedSelectionView(props: {
  selected: readonly { key: string; title: string }[];
  busy: boolean;
  disabled: boolean;
  error: string;
  onRemove: (key: string) => void;
  onInclude: () => void;
  onExclude: () => void;
  children: JSX.Element;
}) {
  return (
    <details class="advanced-selection-picker">
      <summary>{t("Ajouter ou exclure des éléments")}</summary>
      {props.children}
      <div class="choice-chips">
        <For each={props.selected}>
          {(row) => (
            <button
              type="button"
              disabled={props.busy || props.disabled}
              onClick={() => props.onRemove(row.key)}
            >
              {row.title} ×
            </button>
          )}
        </For>
      </div>
      <div class="settings-actions">
        <button
          type="button"
          disabled={props.busy || props.disabled || !props.selected.length}
          onClick={props.onInclude}
        >
          {t("Inclure la sélection")}
        </button>
        <button
          type="button"
          disabled={props.busy || props.disabled || !props.selected.length}
          onClick={props.onExclude}
        >
          {t("Exclure la sélection")}
        </button>
      </div>
      <Feedback error persistent message={props.error} />
      <Show when={props.busy}>
        <p role="status">{t("Chargement…")}</p>
      </Show>
    </details>
  );
}
