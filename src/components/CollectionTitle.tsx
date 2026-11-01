import type { JSX } from "solid-js";
/** Keep the mode immediately after the name, before duration and action controls. */
export function CollectionTitle(props: { name: string; children?: JSX.Element }) {
  return (
    <div class="collection-title">
      <strong>{props.name}</strong>
      {props.children}
    </div>
  );
}
