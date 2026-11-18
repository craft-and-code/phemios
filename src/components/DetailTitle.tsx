import type { JSX } from "solid-js";

/** Keep links in their own column beside the title's first line. */
export function DetailTitle(props: { title: string; children?: JSX.Element }) {
  return (
    <div class="detail-title">
      <h1>{props.title}</h1>
      <div class="detail-title-links">{props.children}</div>
    </div>
  );
}
