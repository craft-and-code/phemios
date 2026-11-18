import { splitProps, type JSX, type ParentProps } from "solid-js";
import "./CatalogueRelations.css";

/** One native disclosure shell for catalogue relations, metadata and source evidence. */
export function CatalogueDisclosure(
  props: JSX.DetailsHtmlAttributes<HTMLDetailsElement> & { heading: JSX.Element },
) {
  const [own, rest] = splitProps(props, ["heading", "class", "children"]);
  return (
    <details {...rest} class={`catalogue-relation ${own.class ?? ""}`}>
      <summary>{own.heading}</summary>
      {own.children}
    </details>
  );
}

/** A single gap owns spacing, independently of each panel's content or open state. */
export function CatalogueDisclosureGroup(props: ParentProps) {
  return <div class="catalogue-disclosure-group">{props.children}</div>;
}
