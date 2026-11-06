import { For, Show } from "solid-js";
import { t } from "../i18n";
import { additiveCountrySelection, isMac } from "../library/selection";
import { Icon } from "./Icon";
type ChoiceChipsProps = {
  label: string;
} & (
  | { links: readonly { href: string; label: string }[] }
  | {
      choices: readonly { id: string | null; label: string }[];
      selected: readonly (string | null)[];
      onSelect: (value: string | null | undefined, additive: boolean) => void;
    }
);

/** Compact navigation links or named selections with the existing modifier-selection policy. */
export function ChoiceChips(props: ChoiceChipsProps) {
  if ("links" in props) {
    return (
      <nav class="choice-chips" aria-label={props.label}>
        <For each={props.links}>{(link) => <a href={link.href}>{link.label}</a>}</For>
      </nav>
    );
  }
  return (
    <div class="choice-chips" role="group" aria-label={props.label}>
      <button
        aria-pressed={!props.selected.length}
        onClick={() => props.onSelect(undefined, false)}
      >
        {t("Tous")}
      </button>
      <For each={props.choices}>
        {(choice) => (
          <button
            aria-pressed={props.selected.includes(choice.id)}
            onClick={(event) => props.onSelect(choice.id, additiveCountrySelection(event, isMac()))}
          >
            <Show when={props.selected.includes(choice.id)}>
              <span class="choice-chip-marker" aria-hidden="true">
                <Icon name="check" />
              </span>
            </Show>
            {choice.label}
          </button>
        )}
      </For>
    </div>
  );
}
