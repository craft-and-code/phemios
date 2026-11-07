import { splitProps, type JSX } from "solid-js";

import { SearchInput } from "../../packages/ui/SearchInput";
export { SearchInput } from "../../packages/ui/SearchInput";

/** Shared search form geometry with optional controls beside the text field. */
export function SearchField(
  props: JSX.InputHTMLAttributes<HTMLInputElement> & {
    leading?: JSX.Element;
    trailing?: JSX.Element;
    onSearchSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent>;
  },
) {
  const [form, input] = splitProps(props, ["leading", "trailing", "onSearchSubmit"]);
  return (
    <form class="search" role="search" onSubmit={form.onSearchSubmit}>
      {form.leading}
      <SearchInput {...input} />
      {form.trailing}
    </form>
  );
}
