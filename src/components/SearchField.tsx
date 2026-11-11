import { Show, splitProps, type JSX } from "solid-js";

import { IconButton } from "../../packages/ui/IconButton";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { SearchInput } from "../../packages/ui/SearchInput";
export { SearchInput } from "../../packages/ui/SearchInput";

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
