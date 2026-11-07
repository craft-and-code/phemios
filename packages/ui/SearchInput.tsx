import type { JSX } from "solid-js";

/** Search text never opts into browser history suggestions or automatic text corrections. */
export function SearchInput(props: JSX.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      type="search"
      autocomplete="off"
      autocorrect="off"
      autocapitalize="none"
      spellcheck={false}
    />
  );
}
