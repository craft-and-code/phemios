import type { JSX } from "solid-js";

/** Search edits keep native selection, with a double-click selecting the full query. */
export function SearchInput(props: JSX.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      type="search"
      autocomplete="off"
      autocorrect="off"
      autocapitalize="none"
      spellcheck={false}
      onDblClick={(event) => {
        const listener = props.onDblClick;
        if (typeof listener === "function") listener(event);
        else listener?.[0](listener[1], event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        event.currentTarget.select();
      }}
    />
  );
}
