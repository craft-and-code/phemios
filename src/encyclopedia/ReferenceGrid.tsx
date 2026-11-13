import { For } from "solid-js";
import { locale } from "../i18n";
import type { encyclopediaRows } from "./catalog";

/** Present the filtered, bundled editorial cards independently of article services. */
export function ReferenceGrid(props: { rows: ReturnType<typeof encyclopediaRows> }) {
  return (
    <div class="encyclopedia-grid">
      <For each={props.rows}>
        {(row) => (
          <article class="settings-card">
            <h2>{row.title[locale()]}</h2>
            <p>{row.body[locale()]}</p>
            <a href={row.source.url} target="_blank" rel="noreferrer">
              {row.source.title}
            </a>
          </article>
        )}
      </For>
    </div>
  );
}
