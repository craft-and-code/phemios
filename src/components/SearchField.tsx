import { Show, splitProps, type JSX } from "solid-js";

import { IconButton } from "../../packages/ui/IconButton";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { SearchInput } from "../../packages/ui/SearchInput";
export { SearchInput } from "../../packages/ui/SearchInput";

/** Use the application clear action and return focus to the same search input. */
export function ClearableSearchInput(
  props: Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "ref"> & {
    onClear: () => void;
  },
) {
  const [control, input] = splitProps(props, ["onClear"]);
  let field: HTMLInputElement | undefined;
  return (
    <div class="clearable-search-input">
      <SearchInput
        {...input}
        ref={(element) => {
          field = element;
        }}
      />
      <Show when={input.value && !input.disabled}>
        <IconButton
          size="compact"
          label={t("Effacer la recherche")}
          icon={<Icon name="close" />}
          onClick={() => {
            control.onClear();
            field?.focus();
          }}
        />
      </Show>
    </div>
  );
}

/** Shared search form geometry with optional controls beside the text field. */
export function SearchField(
  props: JSX.InputHTMLAttributes<HTMLInputElement> & {
    leading?: JSX.Element;
    trailing?: JSX.Element;
    submit?: { busy: boolean; disabled?: boolean };
    onSearchSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent>;
  },
) {
  const [form, input] = splitProps(props, ["leading", "trailing", "submit", "onSearchSubmit"]);
  return (
    <form
      class="search"
      classList={{ "search-inline-submit": !!form.submit }}
      role="search"
      onSubmit={form.onSearchSubmit}
    >
      {form.leading}
      <SearchInput {...input} />
      <Show when={form.submit}>
        {(submit) => (
          <IconButton
            type="submit"
            size="row"
            label={t("Rechercher")}
            disabled={submit().busy || submit().disabled}
            aria-busy={submit().busy}
            icon={submit().busy ? <span class="spinner" /> : <Icon name="search" />}
          />
        )}
      </Show>
      {form.trailing}
    </form>
  );
}
